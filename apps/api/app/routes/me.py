from typing import Any

from fastapi import APIRouter, HTTPException, status

from app.auth import CurrentUser
from app.db import Database

router = APIRouter(prefix="/v1", tags=["me"])


@router.get("/me")
async def me(user: CurrentUser, db: Database) -> dict[str, Any]:
    profiles = await db.select(
        "profiles",
        {"id": f"eq.{user.id}", "select": "id,email,full_name,firm_role,is_active"},
    )
    if not profiles or not profiles[0]["is_active"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account is not active.")
    memberships = await db.select(
        "client_members",
        {"user_id": f"eq.{user.id}", "select": "client_id,role"},
    )
    return {
        "profile": profiles[0],
        "memberships": memberships,
        "assurance_level": user.assurance_level,
    }
