"""End-to-end agent checks against the local stack with both demo seeds loaded.

FINOPS_INTEGRATION=1 SUPABASE_SECRET_KEY=... FINOPS_PUBLISHABLE_KEY=... uv run pytest -m integration
"""

import hashlib
import os
import uuid

import pytest
from fpdf import FPDF

from app.agents.store import Store
from app.config import Settings
from app.worker import drain

pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(os.environ.get("FINOPS_INTEGRATION") != "1", reason="needs local Supabase and seed data"),
]


@pytest.fixture(scope="module")
def store() -> Store:
    os.environ["FINOPS_AI_MODE"] = "sandbox"
    return Store(
        Settings(
            supabase_url=os.environ.get("FINOPS_SUPABASE_URL", "http://127.0.0.1:54321"),
            supabase_publishable_key=os.environ.get("FINOPS_PUBLISHABLE_KEY", "x"),
            supabase_secret_key=os.environ["SUPABASE_SECRET_KEY"],
        )
    )


def client_id(store: Store, name: str) -> str:
    return store.select("clients", name=f"eq.{name}", select="id")[0]["id"]


def test_no_agent_task_failed(store):
    assert store.select("agent_tasks", status="eq.failed", select="id,error") == []


def test_photo_without_text_goes_to_a_person(store):
    doc = store.select("documents", original_filename="eq.whatsapp-receipt-photo.png", select="id,status")[0]
    assert doc["status"] == "needs_review"
    assert store.select("approvals", subject_id=f"eq.{doc['id']}", subject_type="eq.document_review", select="id")


def test_resent_bill_is_caught_as_a_duplicate(store):
    copy = store.select("documents", original_filename="eq.gul-ahmed-resent-copy.pdf", select="id")[0]
    extraction = store.select("document_extractions", document_id=f"eq.{copy['id']}", select="duplicate_of")[0]
    original = store.select(
        "document_extractions", document_id=f"eq.{extraction['duplicate_of']}", select="document_id"
    )
    assert extraction["duplicate_of"] and original
    # Either copy may be read first; the one read second is held and never drafted twice.
    held = [
        d
        for d in (copy["id"], extraction["duplicate_of"])
        if store.select("approvals", subject_id=f"eq.{d}", subject_type="eq.document_review", select="id")
    ]
    assert len(held) == 1
    assert (
        len(
            store.select(
                "journal_entries", source_document_id=f"in.({copy['id']},{extraction['duplicate_of']})", select="id"
            )
        )
        == 1
    )


def test_ledger_bank_balance_agrees_with_the_bank_statement(store):
    indus = client_id(store, "Indus Textile Traders")
    statement = store.select(
        "bank_transactions", client_id=f"eq.{indus}", txn_date="lte.2026-10-31", select="amount_paisa,status"
    )
    assert all(t["status"] == "matched" for t in statement)
    expected = 6_000_000_00 + sum(t["amount_paisa"] for t in statement)
    rows = store.rpc("ledger_monthly", {"p_client_id": indus, "p_to": "2026-10-31"})
    bank = sum(r["debit_paisa"] - r["credit_paisa"] for r in rows if r["account_code"] == "1110")
    assert bank == expected


def test_month_end_reports_balance_and_explain_only_their_own_figures(store):
    for report in store.select("agent_outputs", kind="eq.management_accounts", select="body"):
        body = report["body"]
        assert body["balance_sheet"]["balances"] is True
        assert body["commentary"]
        assert body["basis"].startswith("Posted journal entries only")


def test_tax_workpaper_uses_only_the_approved_rule(store):
    indus = client_id(store, "Indus Textile Traders")
    paper = store.select("tax_workpapers", client_id=f"eq.{indus}", select="figures,review_flags")[0]
    withholding = [f for f in paper["figures"] if "Withholding on freight" in f["label"]]
    assert len(withholding) == 1 and withholding[0]["amount_paisa"] > 0
    assert any("not approved" in flag for flag in paper["review_flags"])


def test_a_new_bill_flows_from_upload_to_the_approval_center(store):
    indus = client_id(store, "Indus Textile Traders")
    number = f"TCS-{uuid.uuid4().hex[:6].upper()}"
    # A different amount each run, so a re-run is not (correctly) held as a duplicate.
    rupees = 20_000 + uuid.uuid4().int % 5_000
    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("Helvetica", size=11)
    for line in [
        "TCS Couriers (Pvt) Ltd",
        "INVOICE",
        f"Invoice No: {number}",
        "Invoice Date: 10/11/2026",
        "Bill To: Indus Textile Traders (Pvt) Ltd",
        f"Courier and cartage 1 {rupees:,}.00 {rupees:,}.00",
        f"Subtotal: {rupees:,}.00",
        f"Grand Total: Rs {rupees:,}.00",
    ]:
        pdf.cell(0, 7, line, new_x="LMARGIN", new_y="NEXT")
    data = bytes(pdf.output())
    doc = store.insert(
        "documents",
        {
            "client_id": indus,
            "storage_path": "pending",
            "original_filename": f"{number}.pdf",
            "mime_type": "application/pdf",
            "size_bytes": len(data),
            "sha256": hashlib.sha256(data).hexdigest(),
        },
    )[0]
    path = f"{indus}/{doc['id']}/{number}.pdf"
    store.upload("client-documents", path, data, "application/pdf")
    store.update("documents", {"storage_path": path}, id=f"eq.{doc['id']}")
    store.insert("agent_tasks", {"client_id": indus, "agent": "document_intelligence", "document_id": doc["id"]})

    assert drain(store) >= 2  # Document Intelligence, then Bookkeeping

    entry = store.select("journal_entries", source_document_id=f"eq.{doc['id']}", select="*")[0]
    assert entry["status"] == "draft" and entry["total_paisa"] == rupees * 100
    lines = store.select(
        "journal_lines", entry_id=f"eq.{entry['id']}", select="debit_paisa,credit_paisa,accounts(code)"
    )
    assert {(line["accounts"]["code"], line["debit_paisa"], line["credit_paisa"]) for line in lines} == {
        ("5400", rupees * 100, 0),
        ("2100", 0, rupees * 100),
    }
    approval = store.select("approvals", subject_id=f"eq.{entry['id']}", select="status,risk,summary")[0]
    assert approval["status"] == "pending" and "TCS Couriers" in approval["summary"]
    assert store.select("invoices", number=f"eq.{number}", select="kind")[0]["kind"] == "payable"


def test_audit_package_lists_unusual_entries_by_plain_rules(store):
    indus = client_id(store, "Indus Textile Traders")
    store.insert(
        "agent_tasks",
        {
            "client_id": indus,
            "agent": "audit_evidence",
            "input": {"period_start": "2026-07-01", "period_end": "2026-10-31"},
        },
    )
    assert drain(store) >= 1
    pack = store.select(
        "agent_outputs",
        client_id=f"eq.{indus}",
        kind="eq.audit_package",
        select="body",
        order="created_at.desc",
        limit="1",
    )[0]["body"]
    rules = {a["rule"] for a in pack["anomalies"]}
    assert "sunday" in rules
    # The monthly salary is the same round sum each month, so it is not flagged.
    assert not any("SALARY" in a["memo"] and a["rule"] == "round_sum" for a in pack["anomalies"])
    assert all(a["entry_id"] and a["issue"] for a in pack["anomalies"])
