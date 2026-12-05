"""AI providers reached over plain HTTPS: Google Gemini (has a free tier), Groq and OpenRouter.

They are asked exactly what Claude is asked (prompts.py) and must answer with JSON that fills
the same schemas. The answer is parsed with the schema; anything that does not fit is retried
once with the error, then the task goes to a person. Rate limits and server errors raise
ProviderBusy, which the orchestrator retries later with backoff.

The key is passed in by the caller (from the firm's settings in Vault, or the environment); it
is sent only to the provider's own host, in a header, and never logged.

Every answer received is counted in `usage` (model and the tokens the provider reported), which
the orchestrator saves after each task. When the partner has not chosen a model, the light steps
(sorting a question, drafting a reminder) go to the provider's smaller model, which has its own
free limit; reading documents, choosing accounts and writing reports stay on the main model.
"""

import base64
import json
import re
from typing import Any, TypeVar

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
# Checked 05/12/2026 against Google's model and pricing pages, Groq's models and deprecations
# pages, and OpenRouter's model list.
DEFAULT_MODELS = {
    "gemini": "gemini-3.8-flash",
    "groq": "openai/gpt-oss-120b",
    "openrouter": "google/gemini-3.8-flash",
}
LIGHT_MODELS = {
    "gemini": "gemini-3.5-flash-lite",
    "groq": "openai/gpt-oss-20b",
    "openrouter": "google/gemini-3.5-flash-lite",
}
LIGHT_STEPS = frozenset({"classify_question", "draft_reminder"})
# Models the providers have shut down or stopped offering, and what they recommend instead. A
# model saved in Settings before then is read as its replacement; the usage record shows which
# model really answered.
RETIRED_MODELS = {
    "gemini-2.5-flash": "gemini-3.8-flash",
    "meta-llama/llama-4-scout-17b-16e-instruct": "openai/gpt-oss-120b",
    "llama-3.1-8b-instant": "openai/gpt-oss-20b",
    "google/gemini-2.5-flash": "google/gemini-3.8-flash",
    "meta-llama/llama-3.3-70b-instruct:free": "google/gemma-4-31b-it:free",
}
# Groq's current production chat models read text only.
TEXT_ONLY_MODELS = frozenset({"openai/gpt-oss-120b", "openai/gpt-oss-20b", "llama-3.3-70b-versatile"})


def current_model(model: str | None) -> str | None:
    """The model to call for a saved name: its replacement if the provider has retired it."""
    return RETIRED_MODELS.get(model, model) if model else None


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
    _model: str
    _light: str | None
    usage: list[dict[str, Any]]

    def _setup(self, provider: str, model: str | None) -> None:
        chosen = current_model(model)
        self._model = chosen or DEFAULT_MODELS[provider]
        # A model the partner chose is used for every step.
        self._light = None if chosen else LIGHT_MODELS.get(provider)
        self.usage = []

    def model_for(self, purpose: str) -> str:
        return self._light if self._light and purpose in LIGHT_STEPS else self._model

    def _count(self, purpose: str, model: str, input_tokens: Any, output_tokens: Any, ok: bool) -> None:
        def whole(v: Any) -> int:
            return v if isinstance(v, int) and v >= 0 else 0

        self.usage.append(
            {
                "provider": self.name,
                "model": model[:120],
                "purpose": purpose,
                "input_tokens": whole(input_tokens),
                "output_tokens": whole(output_tokens),
                "ok": ok,
            }
        )

    def _call(
        self, schema: dict, doc: DocumentContent | None, text: str, max_tokens: int, use_schema: bool, purpose: str
    ) -> str:
        raise NotImplementedError

    def _ask(
        self, model: type[T], text: str, doc: DocumentContent | None = None, max_tokens: int = 8000, *, purpose: str
    ) -> T:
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
                answer = self._call(schema, doc, ask, max_tokens, use_schema, purpose)
            except _SchemaRejected:
                use_schema = False  # this model does not take a schema; describe it in the prompt instead
                answer = self._call(schema, doc, ask, max_tokens, use_schema, purpose)
            try:
                return model.model_validate_json(_json_text(answer))
            except ValidationError as exc:
                self.usage[-1]["ok"] = False
                last_error = "; ".join(f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors()[:5])
                if attempt == 1:
                    raise ProviderError(
                        f"The AI answer did not fit the expected form ({last_error}); a person needs to handle it."
                    ) from exc
        raise ProviderError("The AI gave no usable answer.")

    def extract_document(self, doc: DocumentContent, client_name: str) -> ExtractedDocument:
        return self._ask(ExtractedDocument, prompts.extract_document(client_name), doc, purpose="extract_document")

    def extract_statement(self, doc: DocumentContent) -> ExtractedStatement:
        return self._ask(
            ExtractedStatement, prompts.EXTRACT_STATEMENT, doc, max_tokens=32000, purpose="extract_statement"
        )

    def choose_account(self, facts: dict, chart: list[dict]) -> AccountChoice:
        return self._ask(AccountChoice, prompts.choose_account(facts, chart), max_tokens=2000, purpose="choose_account")

    def classify_question(self, question: str) -> CfoIntent:
        return self._ask(CfoIntent, prompts.classify_question(question), max_tokens=1000, purpose="classify_question")

    def write_narrative(self, purpose: str, facts: dict) -> Narrative:
        return self._ask(Narrative, prompts.narrative(purpose, facts), max_tokens=2000, purpose="write_narrative")

    def draft_reminder(self, facts: dict) -> Reminder:
        return self._ask(Reminder, prompts.reminder(facts), max_tokens=2000, purpose="draft_reminder")


class _SchemaRejected(Exception):
    pass


def _schema_instruction(schema: dict) -> str:
    return f"\n\nAnswer with one JSON object, and nothing else, that matches this JSON Schema:\n{json.dumps(schema)}"


class GeminiProvider(_JsonProvider):
    """Google's Gemini API. Reads PDFs and photos directly, and has a free tier."""

    name = "gemini"

    def __init__(self, api_key: str, model: str | None = None, client: httpx.Client | None = None) -> None:
        self._key = api_key
        self._setup("gemini", model)
        self._http = client or httpx.Client(timeout=httpx.Timeout(180.0))

    def _call(
        self, schema: dict, doc: DocumentContent | None, text: str, max_tokens: int, use_schema: bool, purpose: str
    ) -> str:
        model = self.model_for(purpose)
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
            f"{GEMINI_BASE}/models/{model}:generateContent",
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
        meta = data.get("usageMetadata") or {}
        candidates = data.get("candidates") or []
        answered = bool(candidates) and candidates[0].get("finishReason") in (None, "STOP")
        # Thinking tokens are billed as output.
        out = (meta.get("candidatesTokenCount") or 0) + (meta.get("thoughtsTokenCount") or 0)
        self._count(purpose, str(data.get("modelVersion") or model), meta.get("promptTokenCount"), out, answered)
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
        self._setup(name, model)
        self._http = client or httpx.Client(timeout=httpx.Timeout(180.0))

    def _call(
        self, schema: dict, doc: DocumentContent | None, text: str, max_tokens: int, use_schema: bool, purpose: str
    ) -> str:
        model = self.model_for(purpose)
        content: list[dict] = []
        if doc is not None:
            if doc.mime_type.startswith("image/") and model in TEXT_ONLY_MODELS:
                raise ProviderError(
                    f"{model} reads text only, not photos. Use Gemini for photos and scanned PDFs, "
                    "or choose a model that reads images."
                )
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
                "model": model,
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
        data = response.json()
        choice = (data.get("choices") or [{}])[0]
        used = data.get("usage") or {}
        answered = bool(choice.get("message", {}).get("content")) and choice.get("finish_reason") != "length"
        self._count(
            purpose, str(data.get("model") or model), used.get("prompt_tokens"), used.get("completion_tokens"), answered
        )
        if choice.get("finish_reason") == "length":
            raise ProviderError("The AI answer was incomplete; a person needs to handle it.")
        return str(choice.get("message", {}).get("content") or "")
