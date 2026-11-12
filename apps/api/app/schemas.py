from enum import StrEnum
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class AgentKind(StrEnum):
    DOCUMENT_INTELLIGENCE = "document_intelligence"
    BOOKKEEPING = "bookkeeping"
    BANK_RECONCILIATION = "bank_reconciliation"
    PAYABLES_RECEIVABLES = "payables_receivables"
    FINANCIAL_REPORTING = "financial_reporting"
    CFO_INTELLIGENCE = "cfo_intelligence"
    TAX_PREPARATION = "tax_preparation"
    AUDIT_EVIDENCE = "audit_evidence"


class TaskCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    client_id: UUID
    agent: AgentKind
    document_id: UUID | None = None
    input: dict[str, Any] = Field(default_factory=dict)


class ApprovalDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["approved", "rejected"]
    note: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def rejection_needs_a_note(self) -> "ApprovalDecision":
        if self.decision == "rejected" and not (self.note or "").strip():
            raise ValueError("A note is required to reject.")
        return self
