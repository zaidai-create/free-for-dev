"""Loads demo data into a LOCAL Supabase stack: firm staff, four clients, periods, a starter
chart of accounts and some sample agent activity. Everything here is invented.

Run from apps/api:  uv run python ../../scripts/seed.py

Safe to run twice. Refuses to touch anything that is not a local stack unless
SEED_ALLOW_REMOTE=1 is set, because it uses the secret key and creates users.
"""

from __future__ import annotations

import hashlib
import os
import sys
from typing import Any
from urllib.parse import urlparse

import httpx

URL = os.environ.get("SUPABASE_URL", "http://127.0.0.1:54321").rstrip("/")
SECRET_KEY = os.environ.get("SUPABASE_SECRET_KEY", "")
PASSWORD = os.environ.get("SEED_PASSWORD", "")

STAFF = [
    # email, full name, firm role
    ("ayesha.siddiqui@demo-firm.test", "Ayesha Siddiqui, FCA", "admin"),
    ("bilal.ahmed@demo-firm.test", "Bilal Ahmed", "staff"),
    ("sana.malik@demo-firm.test", "Sana Malik, ACA", "staff"),
    ("hamza.qureshi@demo-firm.test", "Hamza Qureshi", "staff"),
    ("imran.sheikh@indus-textile.test", "Imran Sheikh", "external"),
]

CLIENTS = [
    {
        "name": "Indus Textile Traders",
        "legal_name": "Indus Textile Traders (Pvt) Ltd",
        "business_type": "Textile trading, Karachi",
        "ntn": "1234567-8",
        "strn": "3277876112345",
        "service_plan": "full_finance",
        "status": "active",
        "materiality_threshold_paisa": 25_000_000,  # Rs 250,000
        "ledger_backend": "erpnext",
    },
    {
        "name": "Lahore Spice Foods",
        "legal_name": "Lahore Spice Foods (Pvt) Ltd",
        "business_type": "Food manufacturing, Lahore",
        "ntn": "2345678-9",
        "strn": "0300987654321",
        "service_plan": "bookkeeping_tax",
        "status": "active",
        "materiality_threshold_paisa": 10_000_000,  # Rs 100,000
        "ledger_backend": "erpnext",
    },
    {
        "name": "Margalla IT Solutions",
        "legal_name": "Margalla IT Solutions (SMC-Pvt) Ltd",
        "business_type": "Software services, Islamabad",
        "ntn": "3456789-0",
        "strn": None,
        "service_plan": "bookkeeping",
        "status": "active",
        "materiality_threshold_paisa": 5_000_000,  # Rs 50,000
        "ledger_backend": "none",
    },
    {
        "name": "Faisalabad Yarn Mills",
        "legal_name": "Faisalabad Yarn Mills Ltd",
        "business_type": "Yarn manufacturing, Faisalabad",
        "ntn": "4567890-1",
        "strn": "0801123456789",
        "service_plan": "full_finance",
        "status": "onboarding",
        "materiality_threshold_paisa": 0,
        "ledger_backend": "none",
    },
]

# client name -> [(staff email, role)]
ASSIGNMENTS = {
    "Indus Textile Traders": [
        ("bilal.ahmed@demo-firm.test", "accountant"),
        ("sana.malik@demo-firm.test", "reviewer"),
        ("imran.sheikh@indus-textile.test", "client_viewer"),
    ],
    "Lahore Spice Foods": [
        ("bilal.ahmed@demo-firm.test", "accountant"),
        ("sana.malik@demo-firm.test", "reviewer"),
    ],
    "Margalla IT Solutions": [
        ("hamza.qureshi@demo-firm.test", "accountant"),
        ("sana.malik@demo-firm.test", "reviewer"),
    ],
    "Faisalabad Yarn Mills": [("hamza.qureshi@demo-firm.test", "accountant")],
}

# A starter chart of accounts. Names only: no tax rates live here.
ACCOUNTS = [
    ("1000", "Assets", "asset", True),
    ("1100", "Cash in Hand", "asset", False),
    ("1110", "Bank Accounts", "asset", False),
    ("1200", "Trade Receivables", "asset", False),
    ("1300", "Inventory", "asset", False),
    ("1400", "Advance Income Tax", "asset", False),
    ("1410", "Input Sales Tax", "asset", False),
    ("1500", "Property, Plant and Equipment", "asset", False),
    ("2000", "Liabilities", "liability", True),
    ("2100", "Trade Payables", "liability", False),
    ("2200", "Output Sales Tax Payable", "liability", False),
    ("2210", "Withholding Tax Payable", "liability", False),
    ("2300", "Accrued Expenses", "liability", False),
    ("3000", "Equity", "equity", True),
    ("3100", "Share Capital", "equity", False),
    ("3200", "Retained Earnings", "equity", False),
    ("4000", "Income", "income", True),
    ("4100", "Sales", "income", False),
    ("4900", "Other Income", "income", False),
    ("5000", "Expenses", "expense", True),
    ("5100", "Cost of Goods Sold", "expense", False),
    ("5200", "Salaries and Wages", "expense", False),
    ("5300", "Rent", "expense", False),
    ("5310", "Electricity and Gas", "expense", False),
    ("5400", "Freight and Cartage", "expense", False),
    ("5500", "Bank Charges", "expense", False),
    ("5900", "Miscellaneous Expenses", "expense", False),
]

PERIODS = [
    ("2026-09-01", "2026-09-30", "closed"),
    ("2026-10-01", "2026-10-31", "in_review"),
    ("2026-11-01", "2026-11-30", "open"),
]

# client name -> sample activity: (file name, type, document status, agent, task status,
# confidence, error, approval summary, risk)
ACTIVITY = {
    "Indus Textile Traders": [
        (
            "gul-ahmed-inv-4471.pdf",
            "bill",
            "needs_review",
            "bookkeeping",
            "awaiting_review",
            0.94,
            None,
            "Purchase of grey cloth from Gul Ahmed Fabrics, Rs 1,180,000",
            "high",
        ),
        (
            "k-electric-oct-2026.pdf",
            "bill",
            "needs_review",
            "bookkeeping",
            "awaiting_review",
            0.97,
            None,
            "K-Electric bill for October, Rs 86,420",
            "low",
        ),
        (
            "hbl-statement-oct-2026.pdf",
            "bank_statement",
            "extracted",
            "bank_reconciliation",
            "awaiting_review",
            0.88,
            None,
            "HBL October statement: 3 payments with no matching bill",
            "medium",
        ),
        (
            "tcs-courier-receipt.jpg",
            "receipt",
            "uploaded",
            "document_intelligence",
            "queued",
            None,
            None,
            None,
            None,
        ),
    ],
    "Lahore Spice Foods": [
        (
            "national-foods-inv-0932.pdf",
            "invoice",
            "approved",
            "bookkeeping",
            "succeeded",
            0.98,
            None,
            None,
            None,
        ),
        (
            "sngpl-gas-bill-oct.pdf",
            "bill",
            "failed",
            "document_intelligence",
            "failed",
            None,
            "Scan too faint to read the amount; a clearer copy is needed.",
            None,
            None,
        ),
        (
            "meezan-statement-oct-2026.pdf",
            "bank_statement",
            "processing",
            "bank_reconciliation",
            "running",
            None,
            None,
            None,
            None,
        ),
    ],
    "Margalla IT Solutions": [
        (
            "office-rent-nov-2026.pdf",
            "bill",
            "needs_review",
            "bookkeeping",
            "awaiting_review",
            0.91,
            None,
            "Office rent for November, Blue Area, Rs 185,000",
            "medium",
        ),
    ],
}


class Api:
    def __init__(self) -> None:
        self.http = httpx.Client(
            timeout=20,
            headers={"apikey": SECRET_KEY, "Authorization": f"Bearer {SECRET_KEY}"},
        )

    def auth(self, method: str, path: str, **kwargs: Any) -> httpx.Response:
        return self.http.request(method, f"{URL}/auth/v1{path}", **kwargs)

    def rest(self, method: str, path: str, **kwargs: Any) -> Any:
        response = self.http.request(method, f"{URL}/rest/v1{path}", **kwargs)
        if not response.is_success:
            sys.exit(f"{method} {path} failed: {response.status_code} {response.text}")
        return response.json() if response.content else None


def main() -> None:
    host = urlparse(URL).hostname or ""
    if host not in ("127.0.0.1", "localhost") and os.environ.get("SEED_ALLOW_REMOTE") != "1":
        sys.exit(f"Refusing to seed {URL}: not a local stack. Demo data is for local use only.")
    if not SECRET_KEY:
        sys.exit("Set SUPABASE_SECRET_KEY (see `pnpm db:status`).")
    if len(PASSWORD) < 12:
        sys.exit("Set SEED_PASSWORD to the demo login password (12+ characters).")

    api = Api()

    # People
    for email, name, _ in STAFF:
        response = api.auth(
            "POST",
            "/admin/users",
            json={
                "email": email,
                "password": PASSWORD,
                "email_confirm": True,
                "user_metadata": {"full_name": name},
            },
        )
        if not response.is_success and response.status_code != 422:
            sys.exit(f"creating {email} failed: {response.status_code} {response.text}")
    users = api.auth("GET", "/admin/users", params={"per_page": 200}).json()["users"]
    user_id = {u["email"]: u["id"] for u in users}
    for email, name, role in STAFF:
        api.rest(
            "PATCH",
            "/profiles",
            params={"id": f"eq.{user_id[email]}"},
            json={"firm_role": role, "full_name": name, "is_active": True},
        )
    partner = user_id[STAFF[0][0]]

    # Clients
    existing = {
        c["name"]: c["id"] for c in api.rest("GET", "/clients", params={"select": "id,name"})
    }
    for client in CLIENTS:
        if client["name"] not in existing:
            row = api.rest(
                "POST",
                "/clients",
                json={**client, "created_by": partner},
                headers={"Prefer": "return=representation"},
            )[0]
            existing[client["name"]] = row["id"]

    for name, client_id in existing.items():
        if name not in ASSIGNMENTS:
            continue
        api.rest(
            "POST",
            "/client_members",
            params={"on_conflict": "client_id,user_id"},
            json=[
                {
                    "client_id": client_id,
                    "user_id": user_id[email],
                    "role": role,
                    "created_by": partner,
                }
                for email, role in ASSIGNMENTS[name]
            ],
            headers={"Prefer": "resolution=merge-duplicates"},
        )
        api.rest(
            "POST",
            "/accounts",
            params={"on_conflict": "client_id,code"},
            json=[
                {
                    "client_id": client_id,
                    "code": code,
                    "name": label,
                    "type": kind,
                    "is_group": group,
                    "created_by": partner,
                }
                for code, label, kind, group in ACCOUNTS
            ],
            headers={"Prefer": "resolution=ignore-duplicates"},
        )
        api.rest(
            "POST",
            "/reporting_periods",
            params={"on_conflict": "client_id,period_start"},
            json=[
                {
                    "client_id": client_id,
                    "period_start": start,
                    "period_end": end,
                    "status": status,
                    "created_by": partner,
                    "closed_by": partner if status == "closed" else None,
                    "closed_at": f"{end}T18:00:00+05:00" if status == "closed" else None,
                }
                for start, end, status in PERIODS
            ],
            headers={"Prefer": "resolution=ignore-duplicates"},
        )

    # Sample agent activity (records only; real files arrive with Stage 2)
    for name, items in ACTIVITY.items():
        client_id = existing[name]
        if api.rest("GET", "/agent_tasks", params={"client_id": f"eq.{client_id}", "limit": "1"}):
            continue
        accountant = user_id[ASSIGNMENTS[name][0][0]]
        for index, item in enumerate(items):
            filename, doc_type, doc_status, agent, status, confidence, error, summary, risk = item
            document = api.rest(
                "POST",
                "/documents",
                json={
                    "client_id": client_id,
                    "storage_path": f"{client_id}/sample/{filename}",
                    "original_filename": filename,
                    "mime_type": "image/jpeg" if filename.endswith(".jpg") else "application/pdf",
                    "size_bytes": 180_000 + index * 37_500,
                    "sha256": hashlib.sha256(f"{name}/{filename}".encode()).hexdigest(),
                    "doc_type": doc_type,
                    "status": doc_status,
                    "uploaded_by": accountant,
                },
                headers={"Prefer": "return=representation"},
            )[0]
            task = api.rest(
                "POST",
                "/agent_tasks",
                json={
                    "client_id": client_id,
                    "agent": agent,
                    "status": status,
                    "document_id": document["id"],
                    "confidence": confidence,
                    "error": error,
                    "attempts": 0 if status == "queued" else 1,
                    "created_by": accountant,
                },
                headers={"Prefer": "return=representation"},
            )[0]
            if summary:
                api.rest(
                    "POST",
                    "/approvals",
                    json={
                        "client_id": client_id,
                        "task_id": task["id"],
                        "subject_type": "bank_reconciliation"
                        if agent == "bank_reconciliation"
                        else "journal_draft",
                        "summary": summary,
                        "risk": risk,
                    },
                )

    print(f"Seeded {len(STAFF)} people and {len(existing)} clients into {URL}.")
    print("Sign in as ayesha.siddiqui@demo-firm.test (partner) with SEED_PASSWORD.")


if __name__ == "__main__":
    main()
