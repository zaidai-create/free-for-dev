"""AI providers reached over plain HTTPS: Google Gemini (has a free tier), Groq and OpenRouter.

They are asked exactly what Claude is asked (prompts.py) and must answer with JSON that fills
the same schemas. The answer is parsed with the schema; anything that does not fit is retried
once with the error, then the task goes to a person. Rate limits and server errors raise
ProviderBusy, which the orchestrator retries later with backoff.

The key is passed in by the caller (from the firm's settings in Vault, or the environment); it
is sent only to the provider's own host, in a header, and never logged.
"""

import base64
import json
import re
from typing import TypeVar

import httpx
from pydantic import BaseModel, ValidationError

from app.agents import prompts
from app.agents.llm import DocumentContent, ProviderError
from app.agents.schemas import AccountChoice, CfoIntent, ExtractedDocument, ExtractedStatement, Narrative, Reminder

T = TypeVar("T", bound=BaseModel)

GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta"
OPENAI_COMPATIBLE_BASE = {
    "groq": "https://api.groq.com/openai/v1",
    "openrouter": "https://openrouter.ai/api/v1",
}
DEFAULT_MODELS = {
    "gemini": "gemini-2.5-flash",
    "groq": "meta-llama/llama-4-scout-17b-16e-instruct",
    "openrouter": "google/gemini-2.5-flash",
}


class ProviderBusy(Exception):
    """The provider is rate-limited or down for now. Not a ProviderError, so the task is retried."""


def plain_schema(model: type[BaseModel]) -> dict:
    """The model's JSON Schema with every $ref inlined and titles and defaults dropped.

    Providers accept different subsets of JSON Schema; this plain form is the common one.
    Property names (which may themselves be called 'title') are kept.
    """
    schema = model.model_json_schema()
    defs = schema.pop("$defs", {})

    def resolve(node: object, property_names: bool = False) -> object:
        if isinstance(node, list):
            return [resolve(v) for v in node]
        if not isinstance(node, dict):
            return node
        if "$ref" in node and not property_names:
            return resolve(defs[str(node["$ref"]).rsplit("/", 1)[-1]])
        out = {}
        for key, value in node.items():
            if not property_names and key in ("title", "default"):
                continue
            out[key] = resolve(value, property_names=(key == "properties" and not property_names))
        return out

    resolved = resolve(schema)
    assert isinstance(resolved, dict)
    return resolved


def _json_text(text: str) -> str:
    """The JSON object in an answer, without the code fences some models add."""
    text = text.strip()
    fenced = re.fullmatch(r"```(?:json)?\s*(.*?)\s*```", text, flags=re.DOTALL)
    return fenced.group(1) if fenced else text


def _raise_for_status(provider: str, response: httpx.Response) -> None:
    if response.status_code == 429 or response.status_code >= 500:
        raise ProviderBusy(f"{provider} is busy or the free limit is used up for now ({response.status_code}).")
    if response.status_code in (401, 403):
        raise ProviderError(f"{provider} refused the API key. A partner should check it in Settings.")
    if not response.is_success:
        detail = ""
        try:
            detail = str(response.json().get("error", {}).get("message", ""))[:200]
        except ValueError:
            pass
        raise ProviderError(f"{provider} could not answer ({response.status_code}). {detail}".strip())


class _JsonProvider:
    """The six agent questions, asked of any provider that can answer in JSON."""

    name = "json"

    def _call(self, schema: dict, doc: DocumentContent | None, text: str, max_tokens: int, use_schema: bool) -> str:
        raise NotImplementedError

    def _ask(self, model: type[T], text: str, doc: DocumentContent | None = None, max_tokens: int = 8000) -> T:
        schema = plain_schema(model)
        use_schema = True
        last_error = ""
        for attempt in range(2):
            ask = (
                text
                if not last_error
                else f"{text}\n\nYour last answer did not fit the schema: {last_error}. Answer again with JSON only."
            )
            try:
                answer = self._call(schema, doc, ask, max_tokens, use_schema)
            except _SchemaRejected:
                use_schema = False  # this model does not take a schema; describe it in the prompt instead
                answer = self._call(schema, doc, ask, max_tokens, use_schema)
            try:
                return model.model_validate_json(_json_text(answer))
            except ValidationError as exc:
                last_error = "; ".join(f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors()[:5])
                if attempt == 1:
                    raise ProviderError(
                        f"The AI answer did not fit the expected form ({last_error}); a person needs to handle it."
                    ) from exc
        raise ProviderError("The AI gave no usable answer.")

    def extract_document(self, doc: DocumentContent, client_name: str) -> ExtractedDocument:
        return self._ask(ExtractedDocument, prompts.extract_document(client_name), doc)

    def extract_statement(self, doc: DocumentContent) -> ExtractedStatement:
        return self._ask(ExtractedStatement, prompts.EXTRACT_STATEMENT, doc, max_tokens=32000)

    def choose_account(self, facts: dict, chart: list[dict]) -> AccountChoice:
        return self._ask(AccountChoice, prompts.choose_account(facts, chart), max_tokens=2000)

    def classify_question(self, question: str) -> CfoIntent:
        return self._ask(CfoIntent, prompts.classify_question(question), max_tokens=1000)

    def write_narrative(self, purpose: str, facts: dict) -> Narrative:
        return self._ask(Narrative, prompts.narrative(purpose, facts), max_tokens=2000)

    def draft_reminder(self, facts: dict) -> Reminder:
        return self._ask(Reminder, prompts.reminder(facts), max_tokens=2000)


class _SchemaRejected(Exception):
    pass


def _schema_instruction(schema: dict) -> str:
    return f"\n\nAnswer with one JSON object, and nothing else, that matches this JSON Schema:\n{json.dumps(schema)}"


class GeminiProvider(_JsonProvider):
    """Google's Gemini API. Reads PDFs and photos directly, and has a free tier."""

    name = "gemini"

    def __init__(self, api_key: str, model: str | None = None, client: httpx.Client | None = None) -> None:
        self._key = api_key
        self._model = model or DEFAULT_MODELS["gemini"]
        self._http = client or httpx.Client(timeout=httpx.Timeout(180.0))

    def _call(self, schema: dict, doc: DocumentContent | None, text: str, max_tokens: int, use_schema: bool) -> str:
        parts: list[dict] = []
        if doc is not None:
            if doc.mime_type == "application/pdf" or doc.mime_type.startswith("image/"):
                parts.append(
                    {"inlineData": {"mimeType": doc.mime_type, "data": base64.standard_b64encode(doc.data).decode()}}
                )
            else:
                parts.append({"text": f"<file name={doc.filename!r}>\n{doc.text or ''}\n</file>"})
        parts.append({"text": text if use_schema else text + _schema_instruction(schema)})
        config: dict = {"responseMimeType": "application/json", "maxOutputTokens": max_tokens, "temperature": 0}
        if use_schema:
            config["responseJsonSchema"] = schema
        response = self._http.post(
            f"{GEMINI_BASE}/models/{self._model}:generateContent",
            headers={"x-goog-api-key": self._key},
            json={
                "systemInstruction": {"parts": [{"text": prompts.SYSTEM}]},
                "contents": [{"role": "user", "parts": parts}],
                "generationConfig": config,
            },
        )
        if use_schema and response.status_code == 400 and "schema" in response.text.lower():
            raise _SchemaRejected
        _raise_for_status("Gemini", response)
        data = response.json()
        candidates = data.get("candidates") or []
        if not candidates:
            reason = data.get("promptFeedback", {}).get("blockReason", "no answer")
            raise ProviderError(f"Gemini gave no answer ({reason}); a person needs to handle it.")
        first = candidates[0]
        if first.get("finishReason") == "MAX_TOKENS":
            raise ProviderError("The AI answer was incomplete; a person needs to handle it.")
        if first.get("finishReason") not in (None, "STOP"):
            raise ProviderError(f"Gemini stopped early ({first.get('finishReason')}); a person needs to handle it.")
        return "".join(p.get("text", "") for p in first.get("content", {}).get("parts", []) if not p.get("thought"))


class OpenAICompatibleProvider(_JsonProvider):
    """Groq or OpenRouter, through the OpenAI-style chat API. Reads photos and the text of PDFs."""

    def __init__(self, name: str, api_key: str, model: str | None = None, client: httpx.Client | None = None) -> None:
        if name not in OPENAI_COMPATIBLE_BASE:
            raise ValueError(f"unknown provider {name!r}")
        self.name = name
        self._base = OPENAI_COMPATIBLE_BASE[name]
        self._key = api_key
        self._model = model or DEFAULT_MODELS[name]
        self._http = client or httpx.Client(timeout=httpx.Timeout(180.0))

    def _call(self, schema: dict, doc: DocumentContent | None, text: str, max_tokens: int, use_schema: bool) -> str:
        content: list[dict] = []
        if doc is not None:
            if doc.mime_type.startswith("image/"):
                url = f"data:{doc.mime_type};base64,{base64.standard_b64encode(doc.data).decode()}"
                content.append({"type": "image_url", "image_url": {"url": url}})
            elif doc.text:
                content.append({"type": "text", "text": f"<file name={doc.filename!r}>\n{doc.text}\n</file>"})
            else:
                raise ProviderError(
                    "This PDF has no text layer (it is a scan). Use Gemini, or upload a photo of each page."
                )
        content.append({"type": "text", "text": text})
        response = self._http.post(
            f"{self._base}/chat/completions",
            headers={"Authorization": f"Bearer {self._key}"},
            json={
                "model": self._model,
                "messages": [
                    {"role": "system", "content": prompts.SYSTEM + _schema_instruction(schema)},
                    {"role": "user", "content": content},
                ],
                "response_format": {"type": "json_object"},
                "max_tokens": max_tokens,
                "temperature": 0,
            },
        )
        _raise_for_status(self.name.capitalize(), response)
        choice = (response.json().get("choices") or [{}])[0]
        if choice.get("finish_reason") == "length":
            raise ProviderError("The AI answer was incomplete; a person needs to handle it.")
        return str(choice.get("message", {}).get("content") or "")
