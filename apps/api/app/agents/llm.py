"""The AI provider behind the agents: Claude when a key is configured, Sandbox otherwise.

Both providers fill the same schemas. Everything they return is checked again by the
validation engine before anything is stored, and nothing they return is ever posted to the
books without a person's approval. The Sandbox provider is rule-based, labelled 'sandbox'
on every record it produces, and never pretends to have read what it could not read.
"""

import base64
import json
import os
from dataclasses import dataclass
from typing import Protocol, TypeVar

from pydantic import BaseModel

from app.agents import sandbox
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

    def extract_document(self, doc: DocumentContent, client_name: str) -> ExtractedDocument: ...
    def extract_statement(self, doc: DocumentContent) -> ExtractedStatement: ...
    def choose_account(self, facts: dict, chart: list[dict]) -> AccountChoice: ...
    def classify_question(self, question: str) -> CfoIntent: ...
    def write_narrative(self, purpose: str, facts: dict) -> Narrative: ...
    def draft_reminder(self, facts: dict) -> Reminder: ...


class SandboxProvider:
    name = "sandbox"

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


SYSTEM = (
    "You work for a Chartered Accountant's firm in Pakistan, preparing records that a "
    "qualified accountant will review before anything is posted. Report only what the "
    "document or the facts you are given actually contain. Never guess a figure: leave a "
    "field empty and add a warning instead. Amounts are in Pakistani rupees unless the "
    "document says otherwise. Dates on Pakistani documents are day first."
)


class ClaudeProvider:
    name = "claude"

    def __init__(self, model: str) -> None:
        import anthropic  # imported here so Sandbox mode needs no key and no network

        # The key comes from the environment (ANTHROPIC_API_KEY); it is never in the code.
        self._client = anthropic.Anthropic(max_retries=3)
        self._model = model

    def _ask(self, schema: type[T], content: list[dict], max_tokens: int = 8000) -> T:
        response = self._client.beta.messages.parse(
            model=self._model,
            max_tokens=max_tokens,
            system=SYSTEM,
            # If the model declines, the API retries on a fallback model in the same call.
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            messages=[{"role": "user", "content": content}],
            output_format=schema,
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
            [
                *self._document_blocks(doc),
                {
                    "type": "text",
                    "text": (
                        f"Our client is {client_name!r}. Read this document and fill the schema. "
                        "doc_type 'invoice' means our client issued it to a customer "
                        "(issued_by_client true); 'bill' means a supplier billed our client. "
                        "Copy amounts exactly as printed. Give a confidence for every field."
                    ),
                },
            ],
        )

    def extract_statement(self, doc: DocumentContent) -> ExtractedStatement:
        return self._ask(
            ExtractedStatement,
            [
                *self._document_blocks(doc),
                {
                    "type": "text",
                    "text": (
                        "This is a bank statement. List every transaction line in order. "
                        "Money in is positive, money out negative. Include the running balance "
                        "and the opening and closing balances when printed."
                    ),
                },
            ],
            max_tokens=32000,
        )

    def choose_account(self, facts: dict, chart: list[dict]) -> AccountChoice:
        return self._ask(
            AccountChoice,
            [
                {
                    "type": "text",
                    "text": (
                        "Choose the one posting account from this client's chart of accounts "
                        "that the main amount of this document belongs to. Use only a code "
                        "from the chart. Explain your reasoning in one or two sentences.\n\n"
                        f"Chart: {json.dumps(chart)}\n\nDocument: {json.dumps(facts, default=str)}"
                    ),
                }
            ],
            max_tokens=2000,
        )

    def classify_question(self, question: str) -> CfoIntent:
        return self._ask(
            CfoIntent,
            [{"type": "text", "text": f"Classify this management question: {question!r}"}],
            max_tokens=1000,
        )

    def write_narrative(self, purpose: str, facts: dict) -> Narrative:
        return self._ask(
            Narrative,
            [
                {
                    "type": "text",
                    "text": (
                        f"Task: {purpose}\nWrite at most 5 short sentences in plain English for "
                        "a Pakistani business owner. Use ONLY figures that appear in the facts "
                        "below, copied exactly as written there. Do not calculate new numbers. "
                        f"\n\nFacts: {json.dumps(facts, default=str)}"
                    ),
                }
            ],
            max_tokens=2000,
        )

    def draft_reminder(self, facts: dict) -> Reminder:
        return self._ask(
            Reminder,
            [
                {
                    "type": "text",
                    "text": (
                        "Draft a short, polite payment reminder from our client to its customer. "
                        "A person will review it and send it; do not promise anything or threaten. "
                        f"Use only these facts: {json.dumps(facts, default=str)}"
                    ),
                }
            ],
            max_tokens=2000,
        )


def get_provider() -> Provider:
    """Claude when ANTHROPIC_API_KEY is set and FINOPS_AI_MODE is not 'sandbox'."""
    mode = os.environ.get("FINOPS_AI_MODE", "auto").lower()
    if mode != "sandbox" and os.environ.get("ANTHROPIC_API_KEY"):
        return ClaudeProvider(os.environ.get("FINOPS_MODEL", DEFAULT_MODEL))
    if mode == "claude":
        raise ProviderError("FINOPS_AI_MODE is 'claude' but ANTHROPIC_API_KEY is not set.")
    return SandboxProvider()
