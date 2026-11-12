from typing import Any
from uuid import UUID

from fastapi import APIRouter, HTTPException, status

from app.auth import CurrentUser
from app.db import Database
from app.schemas import TaskCreate

router = APIRouter(prefix="/v1/tasks", tags=["tasks"])


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_task(body: TaskCreate, user: CurrentUser, db: Database) -> dict[str, Any]:
    """Queue work for an agent. The database decides whether the caller may do this for the
    client; a task can only ever be created in the 'queued' state."""
    row: dict[str, Any] = {
        "client_id": str(body.client_id),
        "agent": body.agent.value,
        "input": body.input,
        "created_by": user.id,
    }
    if body.document_id is not None:
        row["document_id"] = str(body.document_id)
    return await db.insert("agent_tasks", row)


@router.get("/{task_id}")
async def get_task(task_id: UUID, db: Database) -> dict[str, Any]:
    rows = await db.select("agent_tasks", {"id": f"eq.{task_id}", "select": "*"})
    if not rows:
        # Missing and not-allowed look the same, so task ids cannot be probed.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Task not found.")
    return rows[0]
