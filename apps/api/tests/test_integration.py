"""End-to-end checks against the local Supabase stack with seed data loaded.

Run with:
    FINOPS_INTEGRATION=1 FINOPS_PUBLISHABLE_KEY=... SEED_PASSWORD=... uv run pytest -m integration
"""

import os

import httpx
import pytest
from fastapi.testclient import TestClient

from app.auth import _jwks_client
from app.config import Settings, get_settings
from app.main import create_app

pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(os.environ.get("FINOPS_INTEGRATION") != "1", reason="needs local Supabase"),
]

URL = os.environ.get("FINOPS_SUPABASE_URL", "http://127.0.0.1:54321")
KEY = os.environ.get("FINOPS_PUBLISHABLE_KEY", "")
PASSWORD = os.environ.get("SEED_PASSWORD", "")


@pytest.fixture(scope="module")
def api() -> TestClient:
    _jwks_client.cache_clear()
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: Settings(
        supabase_url=URL, supabase_publishable_key=KEY, environment="test"
    )
    return TestClient(app)


def sign_in(email: str) -> dict[str, str]:
    response = httpx.post(
        f"{URL}/auth/v1/token",
        params={"grant_type": "password"},
        headers={"apikey": KEY},
        json={"email": email, "password": PASSWORD},
    )
    response.raise_for_status()
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def client_id(headers: dict[str, str], name: str) -> str | None:
    rows = httpx.get(
        f"{URL}/rest/v1/clients",
        params={"name": f"eq.{name}", "select": "id"},
        headers={**headers, "apikey": KEY},
    ).json()
    return rows[0]["id"] if rows else None


def test_real_token_is_accepted_and_profile_returned(api):
    response = api.get("/v1/me", headers=sign_in("bilal.ahmed@demo-firm.test"))
    assert response.status_code == 200
    body = response.json()
    assert body["profile"]["firm_role"] == "staff"
    assert {m["role"] for m in body["memberships"]} == {"accountant"}


def test_accountant_can_queue_a_task_only_for_their_own_client(api):
    partner = sign_in("ayesha.siddiqui@demo-firm.test")
    bilal = sign_in("bilal.ahmed@demo-firm.test")
    own = client_id(partner, "Indus Textile Traders")
    other = client_id(partner, "Margalla IT Solutions")
    assert own and other
    # Bilal is not assigned to Margalla, so he cannot even see it.
    assert client_id(bilal, "Margalla IT Solutions") is None

    created = api.post(
        "/v1/tasks",
        headers=bilal,
        json={
            "client_id": own,
            "agent": "cfo_intelligence",
            "input": {"question": "How much profit did we make this month?"},
        },
    )
    assert created.status_code == 201
    assert created.json()["status"] == "queued"
    assert api.get(f"/v1/tasks/{created.json()['id']}", headers=bilal).status_code == 200

    refused = api.post(
        "/v1/tasks",
        headers=bilal,
        json={
            "client_id": other,
            "agent": "cfo_intelligence",
            "input": {"question": "How much profit did we make this month?"},
        },
    )
    assert refused.status_code == 403

    # Hamza works on other clients and must not be able to read Bilal's task.
    hamza = sign_in("hamza.qureshi@demo-firm.test")
    assert api.get(f"/v1/tasks/{created.json()['id']}", headers=hamza).status_code == 404


def test_only_the_reviewer_can_decide_and_only_once(api):
    partner = sign_in("ayesha.siddiqui@demo-firm.test")
    pending = httpx.get(
        f"{URL}/rest/v1/approvals",
        params={
            "status": "eq.pending",
            "subject_type": "eq.journal_draft",
            "summary": "like.Bill*",
            "clients.name": "eq.Indus Textile Traders",
            "select": "id,clients!inner(name)",
            "limit": "1",
        },
        headers={**partner, "apikey": KEY},
    ).json()
    if not pending:
        pytest.skip("the sample approval was already decided; reset and reseed to run again")
    approval = pending[0]["id"]

    bilal = sign_in("bilal.ahmed@demo-firm.test")
    sana = sign_in("sana.malik@demo-firm.test")
    path = f"/v1/approvals/{approval}/decision"

    assert api.post(path, headers=bilal, json={"decision": "approved"}).status_code == 403
    approved = api.post(path, headers=sana, json={"decision": "approved"})
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"
    assert api.post(path, headers=sana, json={"decision": "approved"}).status_code == 409


def test_client_user_cannot_use_agent_endpoints(api):
    imran = sign_in("imran.sheikh@indus-textile.test")
    partner = sign_in("ayesha.siddiqui@demo-firm.test")
    own = client_id(partner, "Indus Textile Traders")
    response = api.post("/v1/tasks", headers=imran, json={"client_id": own, "agent": "bookkeeping"})
    assert response.status_code == 403
