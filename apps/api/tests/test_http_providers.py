"""The Gemini and OpenAI-compatible providers, against recorded-shape responses (no network)."""

import json

import httpx
import pytest
import respx

from app.agents.http_providers import GeminiProvider, OpenAICompatibleProvider, ProviderBusy, plain_schema
from app.agents.llm import DocumentContent, ProviderError, SandboxProvider, get_provider
from app.agents.schemas import CfoIntent, ExtractedDocument, Narrative

GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
GEMINI_URL = f"{GEMINI_BASE}/gemini-3.8-flash:generateContent"
GEMINI_LITE_URL = f"{GEMINI_BASE}/gemini-3.5-flash-lite:generateContent"
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
KEY = "AIzaTEST-not-a-real-key-0000000000000"


def gemini_answer(payload: dict | str, finish: str = "STOP", usage: dict | None = None) -> httpx.Response:
    text = payload if isinstance(payload, str) else json.dumps(payload)
    body: dict = {"candidates": [{"content": {"parts": [{"text": text}]}, "finishReason": finish}]}
    if usage:
        body["usageMetadata"] = usage
    return httpx.Response(200, json=body)


def test_plain_schema_inlines_refs_and_keeps_property_names():
    schema = plain_schema(ExtractedDocument)
    assert "$defs" not in json.dumps(schema) and "$ref" not in json.dumps(schema)
    assert "title" not in schema
    assert "properties" in schema


@respx.mock
def test_gemini_reads_a_pdf_inline_and_parses_the_answer():
    route = respx.post(GEMINI_URL).mock(return_value=gemini_answer({"text": "Sales rose to Rs 1,200,000."}))
    provider = GeminiProvider(KEY)
    result = provider.write_narrative("Explain the month", {"sales": "Rs 1,200,000"})
    assert isinstance(result, Narrative) and result.text == "Sales rose to Rs 1,200,000."
    request = route.calls.last.request
    assert request.headers["x-goog-api-key"] == KEY
    assert KEY not in str(request.url)  # the key goes in a header, never in the URL or logs
    body = json.loads(request.content)
    assert body["generationConfig"]["responseMimeType"] == "application/json"
    assert "responseJsonSchema" in body["generationConfig"]


@respx.mock
def test_gemini_sends_pdf_bytes_for_documents():
    route = respx.post(GEMINI_URL).mock(return_value=gemini_answer({"intent": "cash_forecast"}))
    provider = GeminiProvider(KEY)
    doc = DocumentContent(mime_type="application/pdf", data=b"%PDF-1.4 test", text=None, filename="bill.pdf")
    provider._ask(CfoIntent, "classify", doc, purpose="extract_document")
    parts = json.loads(route.calls.last.request.content)["contents"][0]["parts"]
    assert parts[0]["inlineData"]["mimeType"] == "application/pdf"


@respx.mock
def test_gemini_retries_once_when_the_answer_does_not_fit():
    route = respx.post(GEMINI_URL).mock(side_effect=[gemini_answer({"wrong": 1}), gemini_answer({"text": "ok"})])
    assert GeminiProvider(KEY).write_narrative("x", {}).text == "ok"
    assert route.call_count == 2
    assert "did not fit the schema" in json.loads(route.calls.last.request.content)["contents"][0]["parts"][-1]["text"]


@respx.mock
def test_gemini_falls_back_to_a_prompt_schema_when_the_model_rejects_it():
    route = respx.post(GEMINI_URL).mock(
        side_effect=[
            httpx.Response(400, json={"error": {"message": "Invalid JSON schema"}}),
            gemini_answer('```json\n{"text": "ok"}\n```'),
        ]
    )
    assert GeminiProvider(KEY).write_narrative("x", {}).text == "ok"
    second = json.loads(route.calls.last.request.content)
    assert "responseJsonSchema" not in second["generationConfig"]
    assert "JSON Schema" in second["contents"][0]["parts"][-1]["text"]


@respx.mock
def test_rate_limits_are_retried_later_but_a_bad_key_goes_to_a_person():
    respx.post(GEMINI_URL).mock(return_value=httpx.Response(429, json={"error": {"message": "quota"}}))
    with pytest.raises(ProviderBusy):
        GeminiProvider(KEY).write_narrative("x", {})
    assert not issubclass(ProviderBusy, ProviderError)
    respx.post(GEMINI_URL).mock(return_value=httpx.Response(403, json={"error": {"message": "API key not valid"}}))
    with pytest.raises(ProviderError, match="refused the API key"):
        GeminiProvider(KEY).write_narrative("x", {})


@respx.mock
def test_gemini_incomplete_answer_goes_to_a_person():
    respx.post(GEMINI_URL).mock(return_value=gemini_answer('{"text": "cut', finish="MAX_TOKENS"))
    with pytest.raises(ProviderError, match="incomplete"):
        GeminiProvider(KEY).write_narrative("x", {})


@respx.mock
def test_groq_uses_the_openai_style_api_with_json_mode():
    route = respx.post(GROQ_URL).mock(
        return_value=httpx.Response(
            200, json={"choices": [{"message": {"content": '{"text": "Hello"}'}, "finish_reason": "stop"}]}
        )
    )
    provider = OpenAICompatibleProvider("groq", KEY)
    assert provider.write_narrative("x", {}).text == "Hello"
    body = json.loads(route.calls.last.request.content)
    assert route.calls.last.request.headers["authorization"] == f"Bearer {KEY}"
    assert body["response_format"] == {"type": "json_object"}
    assert "JSON Schema" in body["messages"][0]["content"]


def test_openai_style_providers_cannot_read_a_scanned_pdf():
    provider = OpenAICompatibleProvider("groq", KEY)
    doc = DocumentContent(mime_type="application/pdf", data=b"%PDF", text=None, filename="scan.pdf")
    with pytest.raises(ProviderError, match="no text layer"):
        provider.extract_document(doc, "Client")


def test_provider_choice(monkeypatch):
    for name in ("FINOPS_AI_MODE", "ANTHROPIC_API_KEY", "FINOPS_AI_PROVIDER", "FINOPS_AI_KEY", "FINOPS_MODEL"):
        monkeypatch.delenv(name, raising=False)
    assert isinstance(get_provider(), SandboxProvider)
    assert isinstance(get_provider(lambda: []), SandboxProvider)
    saved = get_provider(lambda: [{"provider": "gemini", "model": "gemini-3.5-flash-lite", "api_key": KEY}])
    assert saved.name == "gemini" and saved.model_for("extract_document") == "gemini-3.5-flash-lite"
    auto = get_provider(lambda: [{"provider": "gemini", "model": "auto", "api_key": KEY}])
    assert auto.model_for("extract_document") == "gemini-3.8-flash"
    assert auto.model_for("classify_question") == "gemini-3.5-flash-lite"
    monkeypatch.setenv("FINOPS_AI_PROVIDER", "groq")
    monkeypatch.setenv("FINOPS_AI_KEY", KEY)
    assert get_provider(lambda: [{"provider": "gemini", "model": "x", "api_key": KEY}]).name == "groq"
    monkeypatch.setenv("FINOPS_AI_MODE", "sandbox")
    assert get_provider().name == "sandbox"


@respx.mock
def test_gemini_counts_the_tokens_of_every_answer_including_a_bad_one():
    respx.post(GEMINI_URL).mock(
        side_effect=[
            gemini_answer({"wrong": 1}, usage={"promptTokenCount": 900, "candidatesTokenCount": 20}),
            gemini_answer(
                {"text": "ok"},
                usage={"promptTokenCount": 950, "candidatesTokenCount": 30, "thoughtsTokenCount": 200},
            ),
        ]
    )
    provider = GeminiProvider(KEY)
    provider.write_narrative("x", {})
    assert provider.usage == [
        {
            "provider": "gemini",
            "model": "gemini-3.8-flash",
            "purpose": "write_narrative",
            "input_tokens": 900,
            "output_tokens": 20,
            "ok": False,
        },
        {
            "provider": "gemini",
            "model": "gemini-3.8-flash",
            "purpose": "write_narrative",
            "input_tokens": 950,
            "output_tokens": 230,
            "ok": True,
        },
    ]


@respx.mock
def test_gemini_counts_an_incomplete_answer_as_failed():
    respx.post(GEMINI_URL).mock(
        return_value=gemini_answer('{"text": "cut', finish="MAX_TOKENS", usage={"promptTokenCount": 10})
    )
    provider = GeminiProvider(KEY)
    with pytest.raises(ProviderError):
        provider.write_narrative("x", {})
    assert [(u["ok"], u["input_tokens"]) for u in provider.usage] == [(False, 10)]


@respx.mock
def test_light_steps_go_to_the_smaller_model_unless_a_model_was_chosen():
    lite = respx.post(GEMINI_LITE_URL).mock(return_value=gemini_answer({"intent": "cash_forecast"}))
    # One answer that fits both questions, so the same mock serves the narrative and the question.
    main = respx.post(GEMINI_URL).mock(return_value=gemini_answer({"text": "ok", "intent": "profit"}))
    provider = GeminiProvider(KEY)
    assert provider.classify_question("How much cash next month?").intent == "cash_forecast"
    provider.write_narrative("x", {})
    assert (lite.call_count, main.call_count) == (1, 1)
    assert [u["model"] for u in provider.usage] == ["gemini-3.5-flash-lite", "gemini-3.8-flash"]

    chosen = GeminiProvider(KEY, "gemini-3.8-flash")
    assert chosen.classify_question("How much cash next month?").intent == "profit"
    assert (lite.call_count, main.call_count) == (1, 2)


def test_a_retired_model_is_read_as_its_replacement():
    assert GeminiProvider(KEY, "gemini-2.5-flash").model_for("extract_document") == "gemini-3.8-flash"
    groq = OpenAICompatibleProvider("groq", KEY, "meta-llama/llama-4-scout-17b-16e-instruct")
    assert groq.model_for("extract_document") == "openai/gpt-oss-120b"
    assert groq.model_for("classify_question") == "openai/gpt-oss-120b"  # a chosen model is used for every step
    assert OpenAICompatibleProvider("openrouter", KEY).model_for("draft_reminder") == "google/gemini-3.5-flash-lite"


@respx.mock
def test_groq_counts_tokens_and_says_its_text_models_cannot_read_photos():
    route = respx.post(GROQ_URL).mock(
        return_value=httpx.Response(
            200,
            json={
                "model": "openai/gpt-oss-20b",
                "choices": [{"message": {"content": '{"intent": "cash_forecast"}'}, "finish_reason": "stop"}],
                "usage": {"prompt_tokens": 410, "completion_tokens": 12},
            },
        )
    )
    provider = OpenAICompatibleProvider("groq", KEY)
    provider.classify_question("Cash?")
    assert json.loads(route.calls.last.request.content)["model"] == "openai/gpt-oss-20b"
    assert provider.usage[0] | {} == {
        "provider": "groq",
        "model": "openai/gpt-oss-20b",
        "purpose": "classify_question",
        "input_tokens": 410,
        "output_tokens": 12,
        "ok": True,
    }
    photo = DocumentContent(mime_type="image/jpeg", data=b"\xff\xd8", text=None, filename="bill.jpg")
    with pytest.raises(ProviderError, match="reads text only"):
        provider.extract_document(photo, "Client")
    assert route.call_count == 1


def test_drain_route_needs_the_token(monkeypatch):
    from fastapi.testclient import TestClient

    from app.config import get_settings
    from app.main import create_app

    monkeypatch.setenv("SUPABASE_URL", "http://127.0.0.1:1")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test")
    monkeypatch.delenv("DRAIN_TOKEN", raising=False)
    get_settings.cache_clear()
    client = TestClient(create_app())
    assert client.post("/internal/drain", headers={"X-Drain-Token": "anything"}).status_code == 404
    monkeypatch.setenv("DRAIN_TOKEN", "a-long-shared-drain-token-for-tests")
    get_settings.cache_clear()
    client = TestClient(create_app())
    assert client.post("/internal/drain").status_code == 404
    assert client.post("/internal/drain", headers={"X-Drain-Token": "wrong"}).status_code == 404
    get_settings.cache_clear()
