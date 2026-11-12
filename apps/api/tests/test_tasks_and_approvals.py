import json

from httpx import Response

from tests.conftest import PUBLISHABLE_KEY, SUPABASE_URL, USER_ID, auth

REST = f"{SUPABASE_URL}/rest/v1"
CLIENT_ID = "00000000-0000-0000-0000-0000000000c1"
TASK_ID = "00000000-0000-0000-0000-0000000000e1"
APPROVAL_ID = "00000000-0000-0000-0000-0000000000f1"
RLS_DENIED = {"code": "42501", "message": "new row violates row-level security policy"}


def test_create_task_acts_as_the_caller(client, supabase, make_token):
    route = supabase.post(f"{REST}/agent_tasks").mock(
        return_value=Response(201, json=[{"id": TASK_ID, "status": "queued"}])
    )
    token = make_token()
    response = client.post(
        "/v1/tasks",
        headers=auth(token),
        json={"client_id": CLIENT_ID, "agent": "document_intelligence"},
    )
    assert response.status_code == 201
    assert response.json()["status"] == "queued"

    sent = route.calls.last.request
    # The database sees the user's own token, never a service key, so RLS applies.
    assert sent.headers["authorization"] == f"Bearer {token}"
    assert sent.headers["apikey"] == PUBLISHABLE_KEY
    body = json.loads(sent.content)
    assert body == {
        "client_id": CLIENT_ID,
        "agent": "document_intelligence",
        "input": {},
        "created_by": USER_ID,
    }


def test_caller_cannot_set_status_or_owner(client, make_token):
    response = client.post(
        "/v1/tasks",
        headers=auth(make_token()),
        json={
            "client_id": CLIENT_ID,
            "agent": "bookkeeping",
            "status": "succeeded",
            "created_by": "00000000-0000-0000-0000-0000000000a1",
        },
    )
    assert response.status_code == 422


def test_unknown_agent_is_rejected(client, make_token):
    response = client.post(
        "/v1/tasks", headers=auth(make_token()), json={"client_id": CLIENT_ID, "agent": "payments"}
    )
    assert response.status_code == 422


def test_task_for_another_client_is_forbidden(client, supabase, make_token):
    supabase.post(f"{REST}/agent_tasks").mock(return_value=Response(403, json=RLS_DENIED))
    response = client.post(
        "/v1/tasks",
        headers=auth(make_token()),
        json={"client_id": "00000000-0000-0000-0000-0000000000c2", "agent": "bookkeeping"},
    )
    assert response.status_code == 403
    assert "row-level" not in response.text


def test_invisible_task_reads_as_missing(client, supabase, make_token):
    supabase.get(f"{REST}/agent_tasks").mock(return_value=Response(200, json=[]))
    assert client.get(f"/v1/tasks/{TASK_ID}", headers=auth(make_token())).status_code == 404


def test_approve_calls_the_database_function(client, supabase, make_token):
    route = supabase.post(f"{REST}/rpc/decide_approval").mock(
        return_value=Response(200, json={"id": APPROVAL_ID, "status": "approved"})
    )
    response = client.post(
        f"/v1/approvals/{APPROVAL_ID}/decision",
        headers=auth(make_token()),
        json={"decision": "approved"},
    )
    assert response.status_code == 200
    assert json.loads(route.calls.last.request.content) == {
        "p_approval_id": APPROVAL_ID,
        "p_decision": "approved",
        "p_note": None,
    }


def test_reject_without_note_never_reaches_the_database(client, supabase, make_token):
    route = supabase.post(f"{REST}/rpc/decide_approval")
    response = client.post(
        f"/v1/approvals/{APPROVAL_ID}/decision",
        headers=auth(make_token()),
        json={"decision": "rejected", "note": "   "},
    )
    assert response.status_code == 422
    assert not route.called


def test_non_reviewer_is_forbidden(client, supabase, make_token):
    supabase.post(f"{REST}/rpc/decide_approval").mock(
        return_value=Response(403, json={"code": "42501", "message": "approval not found"})
    )
    response = client.post(
        f"/v1/approvals/{APPROVAL_ID}/decision",
        headers=auth(make_token()),
        json={"decision": "approved"},
    )
    assert response.status_code == 403


def test_already_decided_is_a_conflict(client, supabase, make_token):
    supabase.post(f"{REST}/rpc/decide_approval").mock(
        return_value=Response(400, json={"code": "22023", "message": "approval is already decided"})
    )
    response = client.post(
        f"/v1/approvals/{APPROVAL_ID}/decision",
        headers=auth(make_token()),
        json={"decision": "approved"},
    )
    assert response.status_code == 409
    assert response.json()["detail"] == "approval is already decided"


def test_database_failure_does_not_leak_details(client, supabase, make_token):
    supabase.get(f"{REST}/agent_tasks").mock(
        return_value=Response(500, json={"code": "XX000", "message": "relation secret_table"})
    )
    response = client.get(f"/v1/tasks/{TASK_ID}", headers=auth(make_token()))
    assert response.status_code == 502
    assert "secret_table" not in response.text
