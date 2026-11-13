"""Structured inputs and outputs of the agents.

The same models are the contract for both providers: the Claude provider asks the model to
fill them (and the SDK validates the reply), the Sandbox provider fills them with rules.
"""

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

DocType = Literal["invoice", "bill", "receipt", "bank_statement", "other"]


class LineItem(BaseModel):
    description: str
    quantity: str | None = None
    unit_price: str | None = None
    amount: str = Field(description="Line amount exactly as printed, e.g. '45,000.00'")


class ExtractedDocument(BaseModel):
    """What the Document Intelligence agent reads from one invoice, bill or receipt."""

    doc_type: DocType
    issued_by_client: bool = Field(description="True when the client itself issued this document (a sales invoice).")
    vendor_name: str | None = None
    vendor_ntn: str | None = None
    customer_name: str | None = None
    invoice_number: str | None = None
    invoice_date: str | None = Field(None, description="As printed, day first, e.g. 05/10/2026")
    due_date: str | None = None
    currency: str = "PKR"
    subtotal: str | None = Field(None, description="Amount before tax, as printed")
    tax: str | None = Field(None, description="Sales tax or other tax amount, as printed")
    total: str | None = Field(None, description="Total payable, as printed")
    line_items: list[LineItem] = Field(default_factory=list)
    field_confidence: dict[str, float] = Field(
        default_factory=dict, description="0..1 per field you filled, e.g. {'total': 0.98}"
    )
    warnings: list[str] = Field(default_factory=list)


class StatementLine(BaseModel):
    date: str
    description: str
    reference: str | None = None
    amount: str = Field(description="Money in positive, money out negative, e.g. '-86,420.00'")
    balance: str | None = None


class ExtractedStatement(BaseModel):
    bank_name: str | None = None
    account: str | None = None
    opening_balance: str | None = None
    closing_balance: str | None = None
    lines: list[StatementLine]
    warnings: list[str] = Field(default_factory=list)


class AccountChoice(BaseModel):
    """The Bookkeeping agent's choice of account for one document."""

    account_code: str
    confidence: float = Field(ge=0, le=1)
    reasoning: str


class Narrative(BaseModel):
    text: str


class Reminder(BaseModel):
    subject: str
    body: str


class ParsedAmount(BaseModel):
    """Used in tests and validation: an amount together with where it came from."""

    paisa: int
    source: str


class CfoIntent(BaseModel):
    intent: Literal[
        "profit",
        "revenue",
        "expenses",
        "overdue_receivables",
        "payables_due",
        "cash_forecast",
        "top_customers",
        "top_expenses",
        "unknown",
    ]
    period_start: date | None = None
    period_end: date | None = None
