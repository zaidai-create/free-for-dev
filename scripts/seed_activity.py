"""Demo activity: real documents for three invented companies, processed by the real agents.

Run after scripts/seed.py, from apps/api:
    SUPABASE_SECRET_KEY=... SUPABASE_PUBLISHABLE_KEY=... SEED_PASSWORD=... \
        uv run python ../../scripts/seed_activity.py

It writes PDF invoices, bills and receipts, CSV bank statements and one photo-like image,
uploads them like a user would, queues the Document Intelligence agent and runs the worker.
Then it signs in as the demo reviewer and approves June to October through the same
approval function people use, so the books are built by the agents and approved by a person.
November is left waiting in the Approval Center. Everything here is invented.
"""

from __future__ import annotations

import csv
import hashlib
import io
import os
import random
import sys
from dataclasses import dataclass
from datetime import date, timedelta

import httpx
from fpdf import FPDF

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "apps", "api"))

from app.agents.store import Store  # noqa: E402
from app.config import Settings  # noqa: E402
from app.worker import drain  # noqa: E402

URL = os.environ.get("SUPABASE_URL", "http://127.0.0.1:54321").rstrip("/")
PUBLISHABLE = os.environ.get("SUPABASE_PUBLISHABLE_KEY", "")
PASSWORD = os.environ.get("SEED_PASSWORD", "")
TODAY = date(2026, 11, 13)
MONTHS = [date(2026, m, 1) for m in range(6, 12)]
ACCOUNTANT = "bilal.ahmed@demo-firm.test"
REVIEWER = "sana.malik@demo-firm.test"
rng = random.Random(2026)


@dataclass
class Doc:
    client: str
    filename: str
    kind: str  # invoice | bill | receipt | statement | image
    issued: date
    party: str
    number: str
    total: int  # paisa
    body: bytes = b""
    mime: str = "application/pdf"


def rupees(paisa: int) -> str:
    return f"{paisa // 100:,}.{paisa % 100:02d}"


def pdf(lines: list[str]) -> bytes:
    doc = FPDF(format="A4")
    doc.add_page()
    doc.set_font("Helvetica", size=11)
    for n, line in enumerate(lines):
        doc.set_font("Helvetica", "B" if n == 0 else "", 14 if n == 0 else 11)
        doc.cell(0, 7, line, new_x="LMARGIN", new_y="NEXT")
    return bytes(doc.output())


def invoice_pdf(
    seller: str,
    seller_ntn: str,
    buyer: str,
    number: str,
    issued: date,
    items: list[tuple[str, int, int]],
    tax_rate: int,
    heading: str = "SALES TAX INVOICE",
) -> tuple[bytes, int]:
    subtotal = sum(qty * rate for _, qty, rate in items)
    tax = subtotal * tax_rate // 100
    lines = [
        seller,
        "Karachi, Pakistan",
        f"NTN: {seller_ntn}",
        heading,
        f"Invoice No: {number}",
        f"Invoice Date: {issued:%d/%m/%Y}",
        f"Due Date: {issued + timedelta(days=30):%d/%m/%Y}",
        f"Bill To: {buyer}",
        "Description Qty Rate Amount",
        *[f"{desc} {qty} {rupees(rate)} {rupees(qty * rate)}" for desc, qty, rate in items],
        f"Subtotal: {rupees(subtotal)}",
    ]
    if tax_rate:
        lines.append(f"Sales Tax @ {tax_rate}%: {rupees(tax)}")
    lines.append(f"Grand Total: Rs {rupees(subtotal + tax)}")
    return pdf(lines), subtotal + tax


def receipt_pdf(shop: str, issued: date, items: list[tuple[str, int, int]]) -> tuple[bytes, int]:
    total = sum(q * r for _, q, r in items)
    return pdf(
        [
            shop,
            "CASH RECEIPT",
            f"Receipt No: CM-{rng.randint(1000, 9999)}",
            f"Date: {issued:%d/%m/%Y}",
            *[f"{d} {q} {rupees(r)} {rupees(q * r)}" for d, q, r in items],
            f"Total: {rupees(total)}",
        ]
    ), total


# --- What each company does ------------------------------------------------------------------

COMPANIES = {
    "Indus Textile Traders": {
        "legal": "Indus Textile Traders (Pvt) Ltd",
        "ntn": "1234567-8",
        "customers": ["Al-Karam Stores", "Khaadi Wholesale", "Sapphire Retail"],
        "sales": [("Printed lawn 3-piece", 400, 2_450_00), ("Cotton cambric bolt", 120, 6_800_00)],
        "bills": [
            ("Gul Ahmed Fabrics (Pvt) Ltd", "2345671-1", "GAF", [("Grey cloth 60x60", 3800, 610_00)], 18),
            ("K-Electric Limited", "0787654-3", "KE", [("Electricity charges commercial", 1, 74_000_00)], 0),
            ("TCS Couriers (Pvt) Ltd", "1109876-5", "TCS", [("Courier and cartage", 1, 18_500_00)], 0),
            ("Al-Habib Estates", "4455667-8", "AHE", [("Office rent", 1, 185_000_00)], 0),
        ],
        "statement_bank": "HBL Habib Bank Limited",
        "salary": 650_000_00,
    },
    "Lahore Spice Foods": {
        "legal": "Lahore Spice Foods (Pvt) Ltd",
        "ntn": "2345678-9",
        "customers": ["Imtiaz Super Market", "Metro Cash and Carry", "Al-Fatah Stores"],
        "sales": [("Masala mix 50g carton", 300, 1_850_00), ("Red chilli powder 1kg", 150, 2_200_00)],
        "bills": [
            ("Punjab Spices Mandi", "3322114-7", "PSM", [("Raw spices red chilli", 2600, 450_00)], 18),
            ("SNGPL", "0011223-4", "SNG", [("Gas bill industrial", 1, 96_000_00)], 0),
            ("Leopards Courier", "5566778-9", "LCS", [("Freight and loading", 1, 22_000_00)], 0),
        ],
        "statement_bank": "Meezan Bank",
        "salary": 380_000_00,
    },
    "Margalla IT Solutions": {
        "legal": "Margalla IT Solutions (SMC-Pvt) Ltd",
        "ntn": "3456789-0",
        "customers": ["Telenor Microfinance Bank", "Zameen Media", "NIC Islamabad"],
        "sales": [("Software development hours", 160, 3_500_00)],
        "bills": [
            ("Blue Area Properties", "6677889-0", "BAP", [("Office rent Blue Area", 1, 185_000_00)], 0),
            ("Nayatel (Pvt) Ltd", "7788990-1", "NYT", [("Internet and goods support", 1, 15_000_00)], 0),
        ],
        "statement_bank": "Bank Alfalah",
        "salary": 520_000_00,
    },
}


def build_documents() -> list[Doc]:
    docs: list[Doc] = []
    for client, c in COMPANIES.items():
        code = "".join(w[0] for w in client.split())
        n = 100
        for month in MONTHS:
            last_day = (month + timedelta(days=32)).replace(day=1) - timedelta(days=1)
            for i in range(2):
                n += 1
                issued = month + timedelta(days=4 + i * 12)
                if issued > TODAY:
                    continue
                customer = c["customers"][(n + i) % len(c["customers"])]
                growth = 100 + MONTHS.index(month) * 6 + rng.randint(-4, 6)
                items = [(d, max(1, q * growth // 100 + rng.randint(-10, 10)), r) for d, q, r in c["sales"]]
                tax = 0 if client == "Margalla IT Solutions" else 18
                body, total = invoice_pdf(c["legal"], c["ntn"], customer, f"{code}-2026-{n}", issued, items, tax)
                docs.append(
                    Doc(client, f"{code}-2026-{n}.pdf", "invoice", issued, customer, f"{code}-2026-{n}", total, body)
                )
            for j, (vendor, ntn, prefix, items, tax) in enumerate(c["bills"]):
                issued = month + timedelta(days=2 + j * 5)
                if issued > TODAY:
                    continue
                varied = [(d, q, r * rng.randint(92, 108) // 100) for d, q, r in items]
                number = f"{prefix}-{month:%m}{rng.randint(100, 999)}"
                body, total = invoice_pdf(vendor, ntn, c["legal"], number, issued, varied, tax, heading="INVOICE")
                docs.append(
                    Doc(client, f"{prefix.lower()}-{month:%Y-%m}.pdf", "bill", issued, vendor, number, total, body)
                )
            issued = min(last_day - timedelta(days=3), TODAY)
            body, total = receipt_pdf(
                "Daewoo Express Cafe", issued, [("Staff tea and refreshments", 1, rng.randint(2_000, 6_000) * 100)]
            )
            docs.append(
                Doc(client, f"receipt-{month:%Y-%m}.pdf", "receipt", issued, "Daewoo Express Cafe", "", total, body)
            )
    return docs


def statement_csv(client: str, month: date, docs: list[Doc], opening: int) -> tuple[bytes, int]:
    """A bank export: customers pay some invoices, the company pays some bills, plus bank charges."""
    end = min((month + timedelta(days=32)).replace(day=1) - timedelta(days=1), TODAY)
    rows: list[tuple[date, str, str, int]] = []
    for d in docs:
        if d.client != client or d.kind not in ("invoice", "bill"):
            continue
        paid_on = d.issued + timedelta(days=18 + (int(hashlib.sha256(d.number.encode()).hexdigest(), 16) % 12))
        if not (month <= paid_on <= end):
            continue
        if d.kind == "invoice" and int(hashlib.sha256(d.number.encode()).hexdigest(), 16) % 5 == 0:
            continue  # this customer has not paid: a missing payment for Agent 3 and an overdue item for Agent 4
        if d.kind == "invoice":
            rows.append(
                (paid_on, f"IBFT FROM {d.party.upper()} INV {d.number}", f"FT{rng.randint(100000, 999999)}", d.total)
            )
        else:
            rows.append((paid_on, f"FUNDS TRANSFER TO {d.party.upper()}", f"CHQ{rng.randint(10000, 99999)}", -d.total))
    rows.append((end - timedelta(days=1), "BANK SERVICE CHARGES", "", -1_250_00))
    if month + timedelta(days=27) <= end:
        rows.append((month + timedelta(days=27), "SALARY TRANSFER STAFF", "", -COMPANIES[client]["salary"]))
    rows.sort()
    balance = opening
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(["Date", "Description", "Reference", "Debit", "Credit", "Balance"])
    for day, desc, ref, amount in rows:
        balance += amount
        debit, credit = (rupees(-amount), "") if amount < 0 else ("", rupees(amount))
        writer.writerow([f"{day:%d/%m/%Y}", desc, ref, debit, credit, rupees(balance)])
    return out.getvalue().encode(), balance


def png_photo() -> bytes:
    """A tiny real PNG standing in for a phone photo of a receipt (no text layer)."""
    import struct
    import zlib

    raw = b"".join(b"\x00" + b"\xf0\xf0\xf0" * 32 for _ in range(32))

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", 32, 32, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw))
        + chunk(b"IEND", b"")
    )


def sign_in(email: str) -> str:
    response = httpx.post(
        f"{URL}/auth/v1/token",
        params={"grant_type": "password"},
        headers={"apikey": PUBLISHABLE},
        json={"email": email, "password": PASSWORD},
    )
    response.raise_for_status()
    return response.json()["access_token"]


def as_user(token: str, function: str, args: dict) -> httpx.Response:
    return httpx.post(
        f"{URL}/rest/v1/rpc/{function}",
        json=args,
        headers={"apikey": PUBLISHABLE, "Authorization": f"Bearer {token}"},
        timeout=30,
    )


def main() -> None:
    if not (os.environ.get("SUPABASE_SECRET_KEY") and PUBLISHABLE and len(PASSWORD) >= 12):
        sys.exit("Set SUPABASE_SECRET_KEY, SUPABASE_PUBLISHABLE_KEY and SEED_PASSWORD (12+ characters).")
    if "127.0.0.1" not in URL and "localhost" not in URL and os.environ.get("SEED_ALLOW_REMOTE") != "1":
        sys.exit("Refusing to seed a non-local project.")
    os.environ.setdefault("FINOPS_AI_MODE", "sandbox")
    # Demo history: agent output takes the date of the document it came from.
    os.environ["FINOPS_DEMO_BACKDATE"] = "1"
    store = Store(
        Settings(
            supabase_url=URL,
            supabase_publishable_key=PUBLISHABLE,
            supabase_secret_key=os.environ["SUPABASE_SECRET_KEY"],
        )
    )
    clients = {c["name"]: c["id"] for c in store.select("clients", select="id,name")}
    accountant = store.select("profiles", email=f"eq.{ACCOUNTANT}", select="id")[0]["id"]
    if store.select("documents", select="id", limit="1"):
        print("Documents already exist; reset the database to seed activity again.")
        return

    docs = build_documents()
    # Extras the agents must handle: a resent duplicate bill and a phone photo with no text layer.
    dup = next(
        d
        for d in docs
        if d.client == "Indus Textile Traders" and d.party.startswith("Gul Ahmed") and d.issued.month == 11
    )
    docs.append(
        Doc(
            dup.client,
            "gul-ahmed-resent-copy.pdf",
            "bill",
            dup.issued,
            dup.party,
            dup.number,
            dup.total,
            dup.body + b"\n%resent",
        )
    )
    docs.append(
        Doc("Indus Textile Traders", "whatsapp-receipt-photo.png", "image", TODAY, "", "", 0, png_photo(), "image/png")
    )
    for client, c in COMPANIES.items():
        balance = 6_000_000_00
        for month in MONTHS:
            body, balance = statement_csv(client, month, docs, balance)
            month_end = min((month + timedelta(days=32)).replace(day=1) - timedelta(days=1), TODAY)
            docs.append(
                Doc(
                    client,
                    f"{c['statement_bank'].split()[0].lower()}-statement-{month:%Y-%m}.csv",
                    "statement",
                    month_end,
                    c["statement_bank"],
                    "",
                    0,
                    body,
                    "text/csv",
                )
            )

    for client, client_id in clients.items():
        if client not in COMPANIES:
            continue
        accounts = {a["code"]: a["id"] for a in store.select("accounts", client_id=f"eq.{client_id}", select="id,code")}
        entry = store.insert(
            "journal_entries",
            {
                "client_id": client_id,
                "entry_date": "2026-06-01",
                "memo": "Opening balances brought forward",
                "reasoning": "Bank balance per the 31/05/2026 statement, funded by the owners.",
                "confidence": 1,
                "total_paisa": 6_000_000_00,
                "created_by": accountant,
            },
        )[0]
        store.insert(
            "journal_lines",
            [
                {
                    "entry_id": entry["id"],
                    "client_id": client_id,
                    "account_id": accounts["1110"],
                    "debit_paisa": 6_000_000_00,
                    "credit_paisa": 0,
                    "line_no": 1,
                    "description": "Bank balance 31/05/2026",
                    "created_by": accountant,
                },
                {
                    "entry_id": entry["id"],
                    "client_id": client_id,
                    "account_id": accounts["3100"],
                    "debit_paisa": 0,
                    "credit_paisa": 6_000_000_00,
                    "line_no": 2,
                    "description": "Owners' capital",
                    "created_by": accountant,
                },
            ],
        )
        store.insert(
            "approvals",
            {
                "client_id": client_id,
                "subject_type": "journal_draft",
                "subject_id": entry["id"],
                "summary": "Opening balances brought forward, Rs 6,000,000",
                "risk": "high",
                "created_by": accountant,
            },
        )

    # Upload in date order, the way the books would be kept month by month.
    docs.sort(key=lambda d: (d.issued, d.kind == "statement"))
    for d in docs:
        client_id = clients[d.client]
        doc_id = store.insert(
            "documents",
            {
                "client_id": client_id,
                "storage_path": "pending",
                "original_filename": d.filename,
                "mime_type": d.mime,
                "size_bytes": len(d.body),
                "sha256": hashlib.sha256(d.body).hexdigest(),
                "doc_type": "bank_statement" if d.kind == "statement" else "unknown",
                "uploaded_by": accountant,
                "created_at": f"{d.issued.isoformat()}T10:00:00+05:00",
            },
        )[0]["id"]
        path = f"{client_id}/{doc_id}/{d.filename}"
        store.upload("client-documents", path, d.body, d.mime)
        store.update("documents", {"storage_path": path}, id=f"eq.{doc_id}")
        store.insert(
            "agent_tasks",
            {"client_id": client_id, "agent": "document_intelligence", "document_id": doc_id, "created_by": accountant, "created_at": f"{d.issued.isoformat()}T10:02:00+05:00"},
        )
    print(f"Uploaded {len(docs)} documents; running the agents...")
    print(f"Processed {drain(store)} agent tasks")

    # The reviewer approves June to October through the real approval function.
    token = sign_in(REVIEWER)
    pending = store.select(
        "approvals", status="eq.pending", select="id,subject_type,subject_id,created_at", order="created_at"
    )
    entries = {e["id"]: e["entry_date"] for e in store.select("journal_entries", select="id,entry_date")}
    matches = {m["id"]: m["bank_transaction_id"] for m in store.select("bank_matches", select="id,bank_transaction_id")}
    txn_dates = {t["id"]: t["txn_date"] for t in store.select("bank_transactions", select="id,txn_date")}
    approved = 0
    for a in pending:
        when = (
            entries.get(a["subject_id"])
            if a["subject_type"] == "journal_draft"
            else (txn_dates.get(matches.get(a["subject_id"], ""), "") if a["subject_type"] == "bank_match" else None)
        )
        if when and when < "2026-11-01":
            response = as_user(token, "decide_approval", {"p_approval_id": a["id"], "p_decision": "approved"})
            approved += response.is_success
    print(f"Reviewer approved {approved} items from June to October")

    # Months before October are closed; October is in review, November open.
    partner = store.select("profiles", email="eq.ayesha.siddiqui@demo-firm.test", select="id")[0]["id"]
    for start in ("2026-06-01", "2026-07-01", "2026-08-01", "2026-09-01"):
        store.update(
            "reporting_periods",
            {"status": "closed", "closed_at": f"{start[:8]}28T18:00:00+05:00", "closed_by": partner},
            period_start=f"eq.{start}",
        )
    store.update("reporting_periods", {"status": "in_review"}, period_start="eq.2026-10-01")

    # A CA-approved demo rule, so the Tax agent has something to calculate with.
    indus = clients["Indus Textile Traders"]
    rule = store.insert(
        "tax_rules",
        {
            "client_id": indus,
            "code": "WHT-FREIGHT-DEMO",
            "name": "Withholding on freight services (demo)",
            "tax_kind": "withholding",
            "applies_to_account_codes": ["5400"],
            "effective_from": "2026-07-01",
            "created_by": partner,
        },
    )[0]
    as_user(
        token,
        "approve_tax_rule",
        {
            "p_rule_id": rule["id"],
            "p_rate_basis_points": 400,
            "p_source_note": "DEMO value for testing only. Verify against current law before real use.",
        },
    )
    store.insert(
        "tax_rules",
        {
            "client_id": None,
            "code": "ST-STANDARD",
            "name": "Sales tax on taxable supplies",
            "tax_kind": "sales_tax",
            "effective_from": "2026-07-01",
            "source_note": "Rate to be entered by the CA from the current notification.",
            "created_by": partner,
        },
    )
    for client_id in clients.values():
        store.insert(
            "compliance_deadlines",
            [
                {
                    "client_id": client_id,
                    "title": "Monthly sales tax return for October (demo date, confirm)",
                    "due_date": "2026-11-18",
                    "created_by": partner,
                },
                {
                    "client_id": client_id,
                    "title": "Withholding statement for the quarter (demo date, confirm)",
                    "due_date": "2027-01-20",
                    "created_by": partner,
                },
            ],
        )

    # Month-end for October, and a few questions to the CFO agent.
    for client in COMPANIES:
        client_id = clients[client]
        store.insert(
            "agent_tasks",
            {
                "client_id": client_id,
                "agent": "orchestrator",
                "created_by": accountant,
                "input": {"period_start": "2026-10-01", "period_end": "2026-10-31"},
            },
        )
    for question in (
        "How much profit did we make this month?",
        "Which customers have overdue payments?",
        "How much cash might we need next month?",
    ):
        store.insert(
            "agent_tasks",
            {
                "client_id": indus,
                "agent": "cfo_intelligence",
                "created_by": accountant,
                "input": {"question": question},
            },
        )
    print(f"Processed {drain(store)} more agent tasks (month-end and CFO questions)")


if __name__ == "__main__":
    main()
