"""Shared plumbing for the agents: the run context and small helpers."""

import hashlib
import io
import os
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any

from app.agents.llm import DocumentContent, Provider
from app.agents.store import Store

BUCKET = "client-documents"


@dataclass
class Context:
    store: Store
    provider: Provider
    task: dict[str, Any]
    client: dict[str, Any]
    today: date = field(default_factory=date.today)
    follow_ups: list[dict[str, Any]] = field(default_factory=list)

    @property
    def stamp(self) -> dict[str, str]:
        """created_at for rows this run writes. Normally the database clock decides. With
        FINOPS_DEMO_BACKDATE=1 (demo seeding only) rows take their task's time instead, so a
        demo history spread over months reads like one."""
        if os.environ.get("FINOPS_DEMO_BACKDATE") == "1" and self.task.get("created_at"):
            return {"created_at": self.task["created_at"]}
        return {}

    @property
    def client_id(self) -> str:
        return self.client["id"]

    @property
    def materiality(self) -> int:
        return int(self.client.get("materiality_threshold_paisa") or 0)

    def log(self, message: str, level: str = "info", **data: Any) -> None:
        self.store.log(self.task, message, level, **data)

    def queue(self, agent: str, **task_input: Any) -> None:
        """Ask the orchestrator to run another agent after this one succeeds."""
        self.follow_ups.append({"agent": agent, **task_input})

    def approval(self, subject_type: str, subject_id: str, summary: str, risk: str) -> dict:
        return self.store.insert(
            "approvals",
            {
                "client_id": self.client_id,
                "task_id": self.task["id"],
                "subject_type": subject_type,
                "subject_id": subject_id,
                "summary": summary[:300],
                "risk": risk,
                "created_by": self.task.get("created_by"),
                **self.stamp,
            },
        )[0]

    def output(
        self, agent: str, kind: str, title: str, body: dict, start: date | None = None, end: date | None = None
    ) -> dict:
        return self.store.insert(
            "agent_outputs",
            {
                "client_id": self.client_id,
                "task_id": self.task["id"],
                "agent": agent,
                "kind": kind,
                "title": title,
                "period_start": start.isoformat() if start else None,
                "period_end": end.isoformat() if end else None,
                "body": body,
                "provider": self.provider.name,
                "created_by": self.task.get("created_by"),
                **self.stamp,
            },
        )[0]

    def accounts(self) -> list[dict[str, Any]]:
        return self.store.select(
            "accounts",
            client_id=f"eq.{self.client_id}",
            is_group="eq.false",
            is_active="eq.true",
            select="id,code,name,type",
            order="code",
        )


def read_content(store: Store, document: dict[str, Any]) -> DocumentContent:
    data = store.download(BUCKET, document["storage_path"])
    mime = document["mime_type"]
    text: str | None = None
    if mime == "application/pdf":
        from pypdf import PdfReader

        try:
            reader = PdfReader(io.BytesIO(data))
            text = "\n".join(page.extract_text() or "" for page in reader.pages)
        except Exception:  # noqa: BLE001 - a broken PDF is reported, not fatal
            text = None
        if text is not None and len(text.strip()) < 20:
            text = None  # a scan: no usable text layer
    elif mime.startswith("text/"):
        text = data.decode("utf-8", errors="replace")
    return DocumentContent(mime_type=mime, data=data, text=text, filename=document["original_filename"])


def dedupe_key(*parts: Any) -> str:
    return hashlib.sha256("|".join(str(p) for p in parts).encode()).hexdigest()[:40]


def month_bounds(day: date) -> tuple[date, date]:
    start = day.replace(day=1)
    end = (start + timedelta(days=32)).replace(day=1) - timedelta(days=1)
    return start, end


def previous_period(start: date, end: date) -> tuple[date, date]:
    prev_end = start - timedelta(days=1)
    return (
        month_bounds(prev_end)
        if start.day == 1 and end == month_bounds(start)[1]
        else (start - (end - start) - timedelta(days=1), prev_end)
    )
