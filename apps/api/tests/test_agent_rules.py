"""Unit tests for the agents' rules: parsing, reading documents, matching, ageing, validation."""

from datetime import date

import pytest

from app.agents import sandbox
from app.agents.bank_reconciliation import score
from app.agents.ledger import Balance, balance_sheet, profit_and_loss, trial_balance_ok
from app.agents.money import format_rupees, parse_date, to_paisa
from app.agents.payables_receivables import aging, bucket
from app.agents.tax_preparation import _rate_of
from app.agents.validation import Findings, ValidationError, check_balanced, check_grounded, check_totals

BILL = """Gul Ahmed Fabrics (Pvt) Ltd
Plot 5, SITE Area, Karachi
NTN: 2345671-1
INVOICE
Invoice No: GAF-10581
Invoice Date: 03/10/2026
Due Date: 02/11/2026
Bill To: Indus Textile Traders (Pvt) Ltd
Description Qty Rate Amount
Grey cloth 60x60 3800 610.00 2,318,000.00
Subtotal: 2,318,000.00
Sales Tax @ 18%: 417,240.00
Grand Total: Rs 2,735,240.00
"""


@pytest.mark.parametrize(
    ("text", "paisa"),
    [
        ("Rs. 1,250.50", 125050),
        ("PKR 86,420", 8642000),
        ("(1,000.00)", -100000),
        ("-45.5", -4550),
        ("2,318,000.00", 231800000),
        ("abc", None),
        ("500.00 Dr", -50000),
    ],
)
def test_amounts_become_paisa(text, paisa):
    assert to_paisa(text) == paisa


@pytest.mark.parametrize(
    ("text", "day"),
    [
        ("05/10/2026", date(2026, 10, 5)),
        ("5-10-26", date(2026, 10, 5)),
        ("05-Oct-2026", date(2026, 10, 5)),
        ("5 October 2026", date(2026, 10, 5)),
        ("2026-10-05", date(2026, 10, 5)),
        ("31/02/2026", None),
        ("", None),
    ],
)
def test_dates_are_day_first(text, day):
    assert parse_date(text) == day


def test_rupees_format():
    assert format_rupees(273524000) == "Rs 2,735,240"
    assert format_rupees(-125050) == "-Rs 1,250.50"


def test_sandbox_reads_a_supplier_bill():
    ext = sandbox.extract_document(BILL, "application/pdf", "Indus Textile Traders")
    assert ext.doc_type == "bill"
    assert ext.issued_by_client is False
    assert ext.vendor_name == "Gul Ahmed Fabrics (Pvt) Ltd"
    assert ext.vendor_ntn == "2345671-1"
    assert ext.invoice_number == "GAF-10581"
    assert parse_date(ext.invoice_date) == date(2026, 10, 3)
    assert parse_date(ext.due_date) == date(2026, 11, 2)
    assert (to_paisa(ext.subtotal), to_paisa(ext.tax), to_paisa(ext.total)) == (231800000, 41724000, 273524000)
    assert ext.customer_name == "Indus Textile Traders (Pvt) Ltd"
    assert len(ext.line_items) == 1 and ext.line_items[0].quantity == "3800"
    assert ext.field_confidence["total"] >= 0.9


def test_sandbox_knows_a_sales_invoice_from_a_bill():
    text = BILL.replace("Gul Ahmed Fabrics (Pvt) Ltd", "Indus Textile Traders (Pvt) Ltd", 1)
    assert sandbox.extract_document(text, "application/pdf", "Indus Textile Traders").doc_type == "invoice"


def test_sandbox_does_not_pretend_to_read_a_photo():
    ext = sandbox.extract_document(None, "image/png", "Indus Textile Traders")
    assert ext.total is None
    assert "no text layer" in ext.warnings[0]


def test_sandbox_reads_a_quoted_bank_csv():
    csv_text = (
        "Date,Description,Reference,Debit,Credit,Balance\n"
        '04/10/2026,IBFT FROM SAPPHIRE RETAIL INV ITT-2026-107,FT123456,,"2,493,989.00","4,993,989.00"\n'
        '30/10/2026,BANK SERVICE CHARGES,,"1,250.00",,"4,992,739.00"\n'
    )
    statement = sandbox.extract_statement(csv_text, "text/csv")
    assert [to_paisa(line.amount) for line in statement.lines] == [249398900, -125000]
    assert statement.lines[0].reference == "FT123456"


def test_sandbox_statement_direction_comes_from_the_running_balance():
    text = (
        "HBL Habib Bank Limited\nAccount Statement\nOpening Balance 1,000.00\n"
        "01/10/2026 IBFT FROM AL KARAM 500.00 1,500.00\n"
        "02/10/2026 CHEQUE 4411 200.00 1,300.00\nClosing Balance 1,300.00\n"
    )
    statement = sandbox.extract_statement(text, "application/pdf")
    assert [to_paisa(line.amount) for line in statement.lines] == [50000, -20000]


@pytest.mark.parametrize(
    ("facts", "code"),
    [
        ({"vendor_name": "K-Electric Limited"}, "5310"),
        ({"description": "SALARY TRANSFER STAFF"}, "5200"),
        ({"description": "BANK SERVICE CHARGES"}, "5500"),
        ({"vendor_name": "TCS Couriers"}, "5400"),
        ({"issued_by_client": True}, "4100"),
        ({"vendor_name": "Unknown Co"}, "5900"),
    ],
)
def test_sandbox_account_choice(facts, code):
    chart = [
        {"code": c, "name": c, "type": "expense"}
        for c in ("4100", "5100", "5200", "5300", "5310", "5400", "5500", "5900")
    ]
    assert sandbox.choose_account(facts, chart).account_code == code


def test_unknown_vendor_gets_low_confidence():
    chart = [{"code": "5900", "name": "Misc", "type": "expense"}]
    assert sandbox.choose_account({"vendor_name": "Unknown Co"}, chart).confidence < 0.6


def test_totals_check_catches_a_mismatch():
    findings = Findings()
    check_totals(100000, 18000, 120000, findings)
    assert findings.warnings and "does not equal" in findings.warnings[0]
    clean = Findings()
    check_totals(100000, 18000, 118050, clean)  # within one rupee of rounding
    assert clean.warnings == []


def test_unbalanced_entries_are_refused():
    with pytest.raises(ValidationError):
        check_balanced([{"debit_paisa": 100}, {"credit_paisa": 90}])
    with pytest.raises(ValidationError):
        check_balanced([{"debit_paisa": 100, "credit_paisa": 100}, {"credit_paisa": 0, "debit_paisa": 0}])
    assert check_balanced([{"debit_paisa": 100, "credit_paisa": 0}, {"debit_paisa": 0, "credit_paisa": 100}]) == 100


def test_ai_text_may_not_bring_its_own_figures():
    facts = "Revenue was Rs 4,385,550 and expenses Rs 3,355,125."
    assert check_grounded("Revenue reached Rs 4,385,550.", facts) == []
    assert check_grounded("Revenue reached Rs 4,385,550, up 12%, to about Rs 5,000,000.", facts) == ["5000000"]


def invoice(**kw):
    base = {
        "id": "i1",
        "kind": "receivable",
        "number": "ITT-2026-107",
        "counterparty": "Sapphire Retail",
        "issue_date": "2026-09-05",
        "due_date": "2026-10-05",
        "total_paisa": 249398900,
        "paid_paisa": 0,
    }
    return base | kw


def txn(**kw):
    base = {
        "txn_date": "2026-10-04",
        "amount_paisa": 249398900,
        "description": "IBFT FROM SAPPHIRE RETAIL INV ITT-2026-107",
        "reference": "FT1",
    }
    return base | kw


def test_exact_match_with_name_and_number_is_confident():
    confidence, diff, days, reasons = score(txn(), invoice())
    assert diff == 0 and days == 1 and confidence >= 0.95
    assert "mentions ITT-2026-107" in reasons


def test_small_difference_is_a_weaker_match():
    confidence, diff, _, _ = score(txn(amount_paisa=249398900 - 150000), invoice())
    assert diff == -150000 and confidence < 0.9


def test_no_match_outside_tolerance_or_before_the_invoice():
    assert score(txn(amount_paisa=200000000), invoice()) is None
    assert score(txn(txn_date="2026-09-01"), invoice()) is None
    assert score(txn(txn_date="2026-12-31"), invoice()) is None


def test_ageing_buckets():
    assert [bucket(d) for d in (-3, 0, 1, 30, 31, 61, 91)] == [
        "Not yet due",
        "Not yet due",
        "1-30 days",
        "1-30 days",
        "31-60 days",
        "61-90 days",
        "Over 90 days",
    ]
    report = aging(
        [invoice(due_date="2026-09-01"), invoice(id="i2", due_date="2026-12-01", paid_paisa=249398900)],
        date(2026, 11, 13),
    )
    assert len(report["rows"]) == 1 and report["rows"][0]["days_overdue"] == 73
    assert report["overdue_paisa"] == 249398900


def test_statements_balance_and_add_up():
    ledger = [
        Balance("1110", "Bank", "asset", 3_000_000, 500_000),
        Balance("3100", "Capital", "equity", 0, 2_000_000),
        Balance("4100", "Sales", "income", 0, 1_000_000),
        Balance("5300", "Rent", "expense", 500_000, 0),
    ]
    assert trial_balance_ok(ledger)
    pnl = profit_and_loss(ledger)
    assert (pnl["revenue_paisa"], pnl["total_expenses_paisa"], pnl["net_profit_paisa"]) == (1_000_000, 500_000, 500_000)
    sheet = balance_sheet(ledger)
    assert sheet["total_assets_paisa"] == 2_500_000 and sheet["balances"]


def test_withholding_rounds_half_up_in_integers():
    assert _rate_of(1_830_000, 400) == 73_200
    assert _rate_of(1, 5000) == 1
