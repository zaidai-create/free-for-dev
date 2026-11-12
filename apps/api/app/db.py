"""Database access as the signed-in user.

Every call carries the caller's own token, so Postgres row level security applies. This
module has no service-role path on purpose: user-facing endpoints must not be able to step
around tenant isolation.
"""

from collections.abc import AsyncIterator
from typing import Annotated, Any

import httpx
from fastapi import Depends, HTTPException, status

from app.auth import CurrentUser
from app.config import Settings, get_settings

# Postgres error codes the API translates into HTTP answers.
PERMISSION_DENIED = "42501"
INVALID_PARAMETER = "22023"


class UserDatabase:
    def __init__(self, settings: Settings, token: str, client: httpx.AsyncClient) -> None:
        self._rest_url = settings.rest_url
        self._client = client
        self._headers = {
            "apikey": settings.supabase_publishable_key,
            "Authorization": f"Bearer {token}",
            "Accept": "application/json",
        }

    async def select(self, table: str, params: dict[str, str]) -> list[dict[str, Any]]:
        response = await self._client.get(
            f"{self._rest_url}/{table}", params=params, headers=self._headers
        )
        return _result(response)

    async def insert(self, table: str, row: dict[str, Any]) -> dict[str, Any]:
        response = await self._client.post(
            f"{self._rest_url}/{table}",
            json=row,
            headers={**self._headers, "Prefer": "return=representation"},
        )
        rows = _result(response)
        return rows[0]

    async def rpc(self, function: str, args: dict[str, Any]) -> Any:
        response = await self._client.post(
            f"{self._rest_url}/rpc/{function}", json=args, headers=self._headers
        )
        return _result(response)


def _result(response: httpx.Response) -> Any:
    if response.is_success:
        return response.json()

    try:
        error = response.json()
    except ValueError:
        error = {}
    code = error.get("code")
    message = error.get("message", "")

    if code == PERMISSION_DENIED or response.status_code in (401, 403):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not have access to this.")
    if code == INVALID_PARAMETER:
        raise HTTPException(status.HTTP_409_CONFLICT, message or "This change is not allowed.")
    if code == "23503":
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "A linked record was not found.")
    # Anything else is our fault or the database's; do not leak details to the caller.
    raise HTTPException(status.HTTP_502_BAD_GATEWAY, "The database request failed.")


async def http_client() -> AsyncIterator[httpx.AsyncClient]:
    # One client per request: nothing is shared between callers or event loops.
    async with httpx.AsyncClient(timeout=httpx.Timeout(10.0)) as client:
        yield client


def user_database(
    user: CurrentUser,
    settings: Annotated[Settings, Depends(get_settings)],
    client: Annotated[httpx.AsyncClient, Depends(http_client)],
) -> UserDatabase:
    return UserDatabase(settings, user.token, client)


Database = Annotated[UserDatabase, Depends(user_database)]
