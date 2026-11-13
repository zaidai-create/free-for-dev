"""Database and file access for the agent worker.

This is the one place that uses the Supabase secret key, and only the worker imports it.
Agents can write drafts, extractions and proposals; posting to the books still happens only
inside decide_approval(), which requires a signed-in reviewer.
"""

from typing import Any
from urllib.parse import quote

import httpx

from app.config import Settings


class StoreError(Exception):
    pass


class Store:
    def __init__(self, settings: Settings, client: httpx.Client | None = None) -> None:
        if settings.supabase_secret_key is None:
            raise StoreError("SUPABASE_SECRET_KEY is not set; the agent worker cannot run.")
        key = settings.supabase_secret_key.get_secret_value()
        self._base = settings.base_url
        self._http = client or httpx.Client(timeout=httpx.Timeout(30.0))
        self._headers = {"apikey": key, "Authorization": f"Bearer {key}"}

    def _check(self, response: httpx.Response) -> Any:
        if not response.is_success:
            raise StoreError(
                f"{response.request.method} {response.request.url.path}: {response.status_code} {response.text[:300]}"
            )
        return response.json() if response.content else None

    def select(self, table: str, **params: str) -> list[dict[str, Any]]:
        return self._check(self._http.get(f"{self._base}/rest/v1/{table}", params=params, headers=self._headers))

    def insert(
        self, table: str, rows: dict | list[dict], upsert_on: str | None = None, merge: bool = False
    ) -> list[dict[str, Any]]:
        prefer = "return=representation"
        params = {}
        if upsert_on:
            prefer += ",resolution=merge-duplicates" if merge else ",resolution=ignore-duplicates"
            params["on_conflict"] = upsert_on
        return self._check(
            self._http.post(
                f"{self._base}/rest/v1/{table}",
                json=rows,
                params=params,
                headers={**self._headers, "Prefer": prefer},
            )
        )

    def update(self, table: str, values: dict, **filters: str) -> list[dict[str, Any]]:
        if not filters:
            raise StoreError("refusing an update without a filter")
        return self._check(
            self._http.patch(
                f"{self._base}/rest/v1/{table}",
                json=values,
                params=filters,
                headers={**self._headers, "Prefer": "return=representation"},
            )
        )

    def rpc(self, function: str, args: dict | None = None) -> Any:
        return self._check(
            self._http.post(f"{self._base}/rest/v1/rpc/{function}", json=args or {}, headers=self._headers)
        )

    def download(self, bucket: str, path: str) -> bytes:
        response = self._http.get(f"{self._base}/storage/v1/object/{bucket}/{quote(path)}", headers=self._headers)
        if not response.is_success:
            raise StoreError(f"download {path}: {response.status_code}")
        return response.content

    def upload(self, bucket: str, path: str, data: bytes, mime_type: str) -> None:
        response = self._http.post(
            f"{self._base}/storage/v1/object/{bucket}/{quote(path)}",
            content=data,
            headers={**self._headers, "Content-Type": mime_type, "x-upsert": "false"},
        )
        if not response.is_success and response.status_code != 409:
            raise StoreError(f"upload {path}: {response.status_code} {response.text[:200]}")

    def log(self, task: dict, message: str, level: str = "info", **data: Any) -> None:
        self.insert(
            "agent_events",
            {"task_id": task["id"], "client_id": task["client_id"], "level": level, "message": message, "data": data},
        )
