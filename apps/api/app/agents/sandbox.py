"""Rule-based stand-ins for the AI, used when no Claude key is configured.

They read the text layer of digital documents with patterns that match common Pakistani
invoice, bill, receipt and bank statement layouts. They are honest about their limits: an
image or a scanned page has no text layer, so they return empty fields and a warning instead
of guessing.
"""

import csv
import io
import re

from app.agents.money import parse_date, to_paisa
from app.agents.schemas import (
    AccountChoice,
    CfoIntent,
    ExtractedDocument,
    ExtractedStatement,
    LineItem,
    Reminder,
    StatementLine,
)

NUM = r"(?:rs\.?|pkr)?\s*([0-9][0-9,]*(?:\.\d{1,2})?)"
DATE = r"([0-9]{1,2}[/\-.][0-9]{1,2}[/\-.][0-9]{2,4}|[0-9]{1,2}[\- ][A-Za-z]{3,9}[\- ,]+[0-9]{2,4})"
NO_SKIP = re.compile(r"registration|strn|\bntn\b|reg\.|\bno\.|number|%\s*$", re.I)

LABELS: dict[str, re.Pattern[str]] = {
    "invoice_number": re.compile(
        r"(?:invoice|inv|bill|receipt|voucher)\s*(?:no\.?|number|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-/]*)", re.I
    ),
    "invoice_date": re.compile(
        r"(?:invoice\s+date|bill\s+date|receipt\s+date|date\s+of\s+issue|^date)\s*[:\-]?\s*" + DATE, re.I
    ),
    "due_date": re.compile(r"due\s*(?:date|by|on)?\s*[:\-]?\s*" + DATE, re.I),
    "vendor_ntn": re.compile(r"\bNTN\s*(?:no\.?|#)?\s*[:\-]?\s*([0-9]{7}-?[0-9])", re.I),
}
AMOUNT_LABELS: dict[str, re.Pattern[str]] = {
    "subtotal": re.compile(
        r"(?:sub\s*-?\s*total|amount\s+(?:excluding|excl\.?)\s+(?:sales\s+)?tax|"
        r"value\s+excl(?:uding|\.)?\s+(?:sales\s+)?tax)\s*[:\-]?\s*" + NUM,
        re.I,
    ),
    "tax": re.compile(r"(?:sales\s+tax|gst|\btax\b)(?:\s*@\s*[0-9.]+\s*%)?\s*[:\-]?\s*" + NUM + r"\s*$", re.I),
    "total": re.compile(
        r"(?:grand\s+total|total\s+(?:amount\s+)?(?:payable|due)|net\s+payable|amount\s+payable|"
        r"amount\s+received|^total(?:\s+amount)?)\s*[:\-]?\s*" + NUM + r"\s*$",
        re.I,
    ),
}
PARTY = {
    "vendor_name": re.compile(r"^(?:from|supplier|vendor|seller|issued\s+by)\s*:\s*(.+)$", re.I),
    "customer_name": re.compile(r"^(?:bill\s+to|sold\s+to|customer|buyer|to|received\s+from)\s*:\s*(.+)$", re.I),
}
ITEM = re.compile(
    r"^(?P<desc>[A-Za-z].*?)\s+(?P<qty>\d+(?:\.\d+)?)\s+(?:x\s+)?(?P<rate>[0-9][0-9,]*(?:\.\d{2})?)\s+"
    r"(?P<amount>[0-9][0-9,]*(?:\.\d{2})?)$"
)
HEADER_WORDS = re.compile(r"^(sales\s+tax\s+)?(invoice|bill|receipt|cash\s+memo|tax\s+invoice)$", re.I)


def _lines(text: str) -> list[str]:
    return [re.sub(r"\s+", " ", line).strip() for line in text.splitlines() if line.strip()]


def detect_type(lines: list[str]) -> str:
    head = " ".join(lines[:12]).lower()
    body = " ".join(lines).lower()
    if "statement" in head and ("opening balance" in body or "closing balance" in body):
        return "bank_statement"
    if "receipt" in head or "cash memo" in head:
        return "receipt"
    if "invoice" in head or "bill" in head:
        return "invoice_or_bill"
    return "other"


def extract_document(text: str | None, mime_type: str, client_name: str) -> ExtractedDocument:
    if not text or not text.strip():
        return ExtractedDocument(
            doc_type="other",
            issued_by_client=False,
            warnings=[
                "Sandbox mode reads only digital PDFs and text files. This file has no text layer "
                "(a photo or a scan): add a Claude API key, or a person enters the figures."
            ],
        )

    lines = _lines(text)
    found: dict[str, str] = {}
    confidence: dict[str, float] = {}
    for line in lines:
        for field, pattern in LABELS.items():
            if field not in found and (m := pattern.search(line)):
                found[field] = m.group(1)
                confidence[field] = 0.92
        for field, pattern in PARTY.items():
            if field not in found and (m := pattern.match(line)):
                found[field] = m.group(1).strip()
                confidence[field] = 0.9
        if NO_SKIP.search(line) and not re.search(r"total|payable", line, re.I):
            continue
        for field, pattern in AMOUNT_LABELS.items():
            if m := pattern.search(line):
                # A later "Grand total" beats an earlier "Total"; the last subtotal or tax wins too.
                found[field] = m.group(1)
                confidence[field] = 0.95

    if "vendor_name" not in found:
        for line in lines[:4]:
            if not HEADER_WORDS.match(line) and not re.search(r"\d{4,}", line):
                found["vendor_name"] = line
                confidence["vendor_name"] = 0.7
                break

    items = [
        LineItem(description=m["desc"], quantity=m["qty"], unit_price=m["rate"], amount=m["amount"])
        for line in lines
        if (m := ITEM.match(line)) and not re.search(r"total|tax", m["desc"], re.I)
    ]

    kind = detect_type(lines)
    vendor = found.get("vendor_name", "")
    issued_by_client = bool(client_name) and client_name.lower() in vendor.lower()
    doc_type = {
        "receipt": "receipt",
        "bank_statement": "bank_statement",
        "invoice_or_bill": "invoice" if issued_by_client else "bill",
    }.get(kind, "other")

    warnings: list[str] = []
    if "total" not in found:
        warnings.append("No total was found on the document.")
    return ExtractedDocument(
        doc_type=doc_type,  # type: ignore[arg-type]
        issued_by_client=issued_by_client,
        vendor_name=found.get("vendor_name"),
        vendor_ntn=found.get("vendor_ntn"),
        customer_name=found.get("customer_name"),
        invoice_number=found.get("invoice_number"),
        invoice_date=found.get("invoice_date"),
        due_date=found.get("due_date"),
        subtotal=found.get("subtotal"),
        tax=found.get("tax"),
        total=found.get("total"),
        line_items=items,
        field_confidence=confidence,
        warnings=warnings,
    )


# --- Bank statements ------------------------------------------------------------------------

CSV_COLUMNS = {
    "date": ("date", "txn date", "transaction date", "value date", "posting date"),
    "description": ("description", "narration", "particulars", "details", "transaction details"),
    "debit": ("debit", "withdrawal", "withdrawals", "paid out", "dr"),
    "credit": ("credit", "deposit", "deposits", "paid in", "cr"),
    "amount": ("amount",),
    "balance": ("balance", "running balance", "closing balance"),
    "reference": ("reference", "ref", "cheque no", "chq no", "instrument no"),
}
STATEMENT_LINE = re.compile(
    r"^" + DATE + r"\s+(?P<rest>.+?)\s+(?P<nums>(?:[0-9][0-9,]*\.\d{2}\s*(?:cr|dr)?\s*){1,3})$", re.I
)


def _column(header: list[str], key: str) -> int | None:
    names = [h.strip().lower() for h in header]
    for alias in CSV_COLUMNS[key]:
        if alias in names:
            return names.index(alias)
    return None


def extract_statement(text: str | None, mime_type: str) -> ExtractedStatement:
    if not text or not text.strip():
        return ExtractedStatement(
            lines=[],
            warnings=["Sandbox mode cannot read a scanned statement. Upload the bank's CSV or PDF export."],
        )
    if mime_type in ("text/csv", "text/plain") and "," in text.splitlines()[0]:
        return _statement_from_csv(text)
    return _statement_from_text(text)


def _statement_from_csv(text: str) -> ExtractedStatement:
    rows = list(csv.reader(io.StringIO(text)))
    header, body = rows[0], rows[1:]
    idx = {key: _column(header, key) for key in CSV_COLUMNS}
    lines: list[StatementLine] = []
    warnings: list[str] = []
    for n, row in enumerate(body, start=2):

        def cell(key: str, row: list[str] = row) -> str:
            i = idx[key]
            return row[i].strip() if i is not None and i < len(row) else ""

        if not any(cell_value.strip() for cell_value in row):
            continue
        debit, credit, amount = to_paisa(cell("debit")), to_paisa(cell("credit")), to_paisa(cell("amount"))
        if amount is None:
            amount = (credit or 0) - (debit or 0)
        if not amount:
            warnings.append(f"Row {n} has no amount and was skipped.")
            continue
        lines.append(
            StatementLine(
                date=cell("date"),
                description=cell("description") or "(no description)",
                reference=cell("reference") or None,
                amount=f"{amount / 100:.2f}",
                balance=cell("balance") or None,
            )
        )
    return ExtractedStatement(lines=lines, warnings=warnings)


def _statement_from_text(text: str) -> ExtractedStatement:
    lines_in = _lines(text)
    bank = lines_in[0] if lines_in else None
    opening = closing = None
    previous: int | None = None
    out: list[StatementLine] = []
    warnings: list[str] = []
    for line in lines_in:
        low = line.lower()
        if "opening balance" in low and (m := re.search(NUM + r"\s*$", line, re.I)):
            opening = m.group(1)
            previous = to_paisa(opening)
            continue
        if "closing balance" in low and (m := re.search(NUM + r"\s*$", line, re.I)):
            closing = m.group(1)
            continue
        m = STATEMENT_LINE.match(line)
        if not m:
            continue
        numbers = re.findall(r"[0-9][0-9,]*\.\d{2}\s*(?:cr|dr)?", m["nums"], re.I)
        balance = to_paisa(numbers[-1])
        if balance is None:
            continue
        if previous is not None and len(numbers) >= 2:
            # The running balance is the most reliable way to tell money in from money out.
            amount = balance - previous
        else:
            amount = to_paisa(numbers[0]) or 0
            warnings.append(f"Direction of '{m['rest'][:40]}' was guessed without a running balance.")
        previous = balance
        if amount == 0:
            continue
        ref = re.search(r"\b(?:ref|chq|cheque)\s*[:#]?\s*([A-Z0-9-]{4,})", m["rest"], re.I)
        out.append(
            StatementLine(
                date=m.group(1),
                description=m["rest"],
                reference=ref.group(1) if ref else None,
                amount=f"{amount / 100:.2f}",
                balance=f"{balance / 100:.2f}",
            )
        )
    return ExtractedStatement(
        bank_name=bank, opening_balance=opening, closing_balance=closing, lines=out, warnings=warnings
    )


# --- Bookkeeping ----------------------------------------------------------------------------

ACCOUNT_RULES: list[tuple[str, tuple[str, ...]]] = [
    (
        "5310",
        ("k-electric", "electric", "wapda", "lesco", "iesco", "mepco", "fesco", "sngpl", "ssgc", "gas bill", "utility"),
    ),
    ("5300", ("rent", "lease", "office space")),
    ("5400", ("freight", "cartage", "courier", "tcs", "leopards", "m&p", "transport", "loading")),
    ("5200", ("salary", "salaries", "wages", "payroll")),
    ("5500", ("bank charges", "bank service charges", "service charges", "commission", "sms alert", "excise duty")),
    ("5100", ("cloth", "fabric", "yarn", "grey", "cotton", "raw material", "spices", "stock", "goods", "purchase")),
]


def choose_account(facts: dict, chart: list[dict]) -> AccountChoice:
    codes = {a["code"] for a in chart}
    if facts.get("issued_by_client") and "4100" in codes:
        return AccountChoice(
            account_code="4100", confidence=0.93, reasoning="Our client issued this invoice, so it is a sale."
        )
    haystack = " ".join(
        str(v)
        for v in (
            facts.get("vendor_name"),
            facts.get("description"),
            *[i.get("description") for i in facts.get("line_items", [])],
        )
        if v
    ).lower()
    for code, words in ACCOUNT_RULES:
        word = next((w for w in words if w in haystack), None)
        if word and code in codes:
            name = next(a["name"] for a in chart if a["code"] == code)
            return AccountChoice(
                account_code=code, confidence=0.9, reasoning=f"'{word}' on the document points to {name}."
            )
    fallback = "5900" if "5900" in codes else sorted(codes)[-1]
    return AccountChoice(
        account_code=fallback,
        confidence=0.45,
        reasoning="No clear keyword; parked in Miscellaneous for the reviewer to classify.",
    )


# --- CFO ------------------------------------------------------------------------------------

INTENTS: list[tuple[str, tuple[str, ...]]] = [
    ("cash_forecast", ("cash", "forecast", "next month", "need")),
    ("overdue_receivables", ("overdue", "late", "owe us", "receivable", "outstanding from")),
    ("payables_due", ("payable", "we owe", "suppliers", "bills due")),
    ("top_customers", ("customer", "best client", "most profitable customer", "products")),
    ("top_expenses", ("expense", "spend", "spending", "cost")),
    ("revenue", ("revenue", "sales", "income")),
    ("profit", ("profit", "loss", "margin", "earn")),
]


def classify_question(question: str) -> CfoIntent:
    q = question.lower()
    for intent, words in INTENTS:
        if any(w in q for w in words):
            return CfoIntent(intent=intent)  # type: ignore[arg-type]
    return CfoIntent(intent="unknown")


def narrative(purpose: str, facts: dict) -> str:
    lines = [str(line) for line in facts.get("summary_lines", [])][:5]
    return " ".join(lines) if lines else "No figures were available for this period."


def reminder(facts: dict) -> Reminder:
    return Reminder(
        subject=f"Payment reminder: invoice {facts['invoice_number']}",
        body=(
            f"Dear {facts['customer']},\n\n"
            f"This is a friendly reminder that invoice {facts['invoice_number']} dated {facts['issue_date']} "
            f"for {facts['amount_due']} was due on {facts['due_date']} and is now {facts['days_overdue']} days overdue.\n\n"
            "If you have already paid, please share the payment details so we can update our records. "
            "Otherwise we would be grateful for payment at your earliest convenience.\n\n"
            f"Regards,\n{facts['client_name']}"
        ),
    )


def parse_date_safe(value: str | None):
    return parse_date(value)
