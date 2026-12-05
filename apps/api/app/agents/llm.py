"""The AI provider behind the agents: Claude, Gemini, Groq or OpenRouter when a key is set, Sandbox otherwise.

Every provider fills the same schemas. Everything they return is checked again by the
validation engine before anything is stored, and nothing they return is ever posted to the
books without a person's approval. The Sandbox provider is rule-based, labelled 'sandbox'
on every record it produces, and never pretends to have read what it could not read.
"""

import base64
import os
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Protocol, TypeVar

from pydantic import BaseModel

from app.agents import prompts, sandbox
from app.agents.schemas import (
    AccountChoice,
    CfoIntent,
    ExtractedDocument,
    ExtractedStatement,
    Narrative,
    Reminder,
)

T = TypeVar("T", bound=BaseModel)

DEFAULT_MODEL = "claude-opus-5-5"
# The light steps (sorting a question, drafting a reminder) go to the smaller model when no
# model is set; documents, accounts and reports stay on the main one.
LIGHT_MODEL = "claude-haiku-5-5"
LIGHT_STEPS = frozenset({"classify_question", "draft_reminder"})


class ProviderError(Exception):
    """The provider could not produce a usable answer; the task goes to a person."""


@dataclass(frozen=True)
class DocumentContent:
    mime_type: str
    data: bytes
    text: str | None  # the text layer of a digital PDF, or the file itself for CSV / text
    filename: str


class Provider(Protocol):
    name: str
    # Calls made since the orchestrator last saved them: provider, model, purpose, tokens, ok.
    usage: list[dict[str, Any]]

    def extract_document(self, doc: DocumentContent, client_name: str) -> ExtractedDocument: ...
    def extract_statement(self, doc: DocumentContent) -> ExtractedStatement: ...
    def choose_account(self, facts: dict, chart: list[dict]) -> AccountChoice: ...
    def classify_question(self, question: str) -> CfoIntent: ...
    def write_narrative(self, purpose: str, facts: dict) -> Narrative: ...
    def draft_reminder(self, facts: dict) -> Reminder: ...


class SandboxProvider:
    name = "sandbox"

    def __init__(self) -> None:
        self.usage: list[dict[str, Any]] = []  # rules, not AI: nothing to count

    def extract_document(self, doc: DocumentContent, client_name: str) -> ExtractedDocument:
        return sandbox.extract_document(doc.text, doc.mime_type, client_name)

    def extract_statement(self, doc: DocumentContent) -> ExtractedStatement:
        return sandbox.extract_statement(doc.text, doc.mime_type)

    def choose_account(self, facts: dict, chart: list[dict]) -> AccountChoice:
        return sandbox.choose_account(facts, chart)

    def classify_question(self, question: str) -> CfoIntent:
        return sandbox.classify_question(question)

    def write_narrative(self, purpose: str, facts: dict) -> Narrative:
        return Narrative(text=sandbox.narrative(purpose, facts))

    def draft_reminder(self, facts: dict) -> Reminder:
        return sandbox.reminder(facts)


SYSTEM = prompts.SYSTEM


class ClaudeProvider:
    name = "claude"

    def __init__(self, model: str | None = None) -> None:
        import anthropic  # imported here so Sandbox mode needs no key and no network

        # The key comes from the environment (ANTHROPIC_API_KEY); it is never in the code.
        self._client = anthropic.Anthropic(max_retries=3)
        self._model = model or DEFAULT_MODEL
        self._light = None if model else LIGHT_MODEL
        self.usage: list[dict[str, Any]] = []

    def model_for(self, purpose: str) -> str:
        return self._light if self._light and purpose in LIGHT_STEPS else self._model

    def _ask(self, schema: type[T], content: list[dict], max_tokens: int = 8000, *, purpose: str) -> T:
        model = self.model_for(purpose)
        response = self._client.beta.messages.parse(
            model=model,
            max_tokens=max_tokens,
            system=SYSTEM,
            # If the model declines, the API retries on a fallback model in the same call.
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            messages=[{"role": "user", "content": content}],
            output_format=schema,
        )
        used = response.usage
        self.usage.append(
            {
                "provider": self.name,
                # The model that answered, which is the fallback if the first one declined.
                "model": str(getattr(response, "model", None) or model)[:120],
                "purpose": purpose,
                "input_tokens": (used.input_tokens or 0)
                + (getattr(used, "cache_creation_input_tokens", None) or 0)
                + (getattr(used, "cache_read_input_tokens", None) or 0),
                "output_tokens": used.output_tokens or 0,
                "ok": response.stop_reason not in ("refusal", "max_tokens") and response.parsed_output is not None,
            }
        )
        if response.stop_reason == "refusal":
            raise ProviderError("The AI declined this request; a person needs to handle it.")
        if response.stop_reason == "max_tokens" or response.parsed_output is None:
            raise ProviderError("The AI answer was incomplete; a person needs to handle it.")
        return response.parsed_output

    @staticmethod
    def _document_blocks(doc: DocumentContent) -> list[dict]:
        if doc.mime_type == "application/pdf":
            data = base64.standard_b64encode(doc.data).decode()
            return [{"type": "document", "source": {"type": "base64", "media_type": doc.mime_type, "data": data}}]
        if doc.mime_type.startswith("image/"):
            data = base64.standard_b64encode(doc.data).decode()
            return [{"type": "image", "source": {"type": "base64", "media_type": doc.mime_type, "data": data}}]
        return [{"type": "text", "text": f"<file name={doc.filename!r}>\n{doc.text or ''}\n</file>"}]

    def extract_document(self, doc: DocumentContent, client_name: str) -> ExtractedDocument:
        return self._ask(
            ExtractedDocument,
            [*self._document_blocks(doc), {"type": "text", "text": prompts.extract_document(client_name)}],
            purpose="extract_document",
        )

    def extract_statement(self, doc: DocumentContent) -> ExtractedStatement:
        return self._ask(
            ExtractedStatement,
            [*self._document_blocks(doc), {"type": "text", "text": prompts.EXTRACT_STATEMENT}],
            max_tokens=32000,
            purpose="extract_statement",
        )

    def choose_account(self, facts: dict, chart: list[dict]) -> AccountChoice:
        return self._ask(
            AccountChoice,
            [{"type": "text", "text": prompts.choose_account(facts, chart)}],
            max_tokens=2000,
            purpose="choose_account",
        )

    def classify_question(self, question: str) -> CfoIntent:
        return self._ask(
            CfoIntent,
            [{"type": "text", "text": prompts.classify_question(question)}],
            max_tokens=1000,
            purpose="classify_question",
        )

    def write_narrative(self, purpose: str, facts: dict) -> Narrative:
        return self._ask(
            Narrative,
            [{"type": "text", "text": prompts.narrative(purpose, facts)}],
            max_tokens=2000,
            purpose="write_narrative",
        )

    def draft_reminder(self, facts: dict) -> Reminder:
        return self._ask(
            Reminder, [{"type": "text", "text": prompts.reminder(facts)}], max_tokens=2000, purpose="draft_reminder"
        )


def from_settings(provider: str, api_key: str, model: str | None = None) -> Provider:
    """The provider a partner chose in Settings (or set in the environment)."""
    from app.agents.http_providers import GeminiProvider, OpenAICompatibleProvider

    # "auto" (or no model) lets the provider pick its main model and route the light steps.
    model = None if not model or model == "auto" else model
    if provider == "gemini":
        return GeminiProvider(api_key, model)
    if provider in ("groq", "openrouter"):
        return OpenAICompatibleProvider(provider, api_key, model)
    if provider == "claude":
        os.environ.setdefault("ANTHROPIC_API_KEY", api_key)
        return ClaudeProvider(model)
    raise ProviderError(f"Unknown AI provider {provider!r}.")


def get_provider(settings_reader: Callable[[], list[dict]] | None = None) -> Provider:
    """Which AI the agents use, in this order:

    1. FINOPS_AI_MODE=sandbox forces Sandbox (tests, demos without a key).
    2. ANTHROPIC_API_KEY in the environment: Claude.
    3. FINOPS_AI_PROVIDER and FINOPS_AI_KEY in the environment: that provider.
    4. The key a partner saved in Settings (read through settings_reader, from Vault).
    5. Otherwise Sandbox.
    """
    mode = os.environ.get("FINOPS_AI_MODE", "auto").lower()
    if mode == "sandbox":
        return SandboxProvider()
    if os.environ.get("ANTHROPIC_API_KEY"):
        return ClaudeProvider(os.environ.get("FINOPS_MODEL") or None)
    if os.environ.get("FINOPS_AI_PROVIDER") and os.environ.get("FINOPS_AI_KEY"):
        return from_settings(
            os.environ["FINOPS_AI_PROVIDER"], os.environ["FINOPS_AI_KEY"], os.environ.get("FINOPS_MODEL")
        )
    if settings_reader is not None:
        rows = settings_reader()
        if rows:
            row = rows[0]
            return from_settings(str(row["provider"]), str(row["api_key"]), str(row.get("model") or "") or None)
    if mode == "claude":
        raise ProviderError("FINOPS_AI_MODE is 'claude' but ANTHROPIC_API_KEY is not set.")
    return SandboxProvider()
