from typing import Any
from uuid import UUID

from fastapi import APIRouter

from app.db import Database
from app.schemas import ApprovalDecision

router = APIRouter(prefix="/v1/approvals", tags=["approvals"])


@router.post("/{approval_id}/decision")
async def decide(approval_id: UUID, body: ApprovalDecision, db: Database) -> dict[str, Any]:
    """Approve or reject. The database function checks that the caller is the client's
    reviewer or a firm admin, that the item is still pending, and writes the audit entry."""
    return await db.rpc(
        "decide_approval",
        {"p_approval_id": str(approval_id), "p_decision": body.decision, "p_note": body.note},
    )
