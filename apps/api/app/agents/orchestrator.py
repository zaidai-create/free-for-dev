"""The central orchestrator: runs one queued task, records the outcome, chains the next agent.

Pipeline for an uploaded document:
    Document Intelligence -> Bookkeeping (invoices, bills, receipts)
                          -> Bank Reconciliation (bank statements)
    ... and every proposal waits in the Approval Center for a person.

A month-end run queues Payables/Receivables, Financial Reporting, Tax Preparation and Audit
Evidence for one client. Failures are retried with back-off when they look temporary, and
sent to a person when they do not.
"""

from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

from app.agents import (
    audit_evidence,
    bank_reconciliation,
    bookkeeping,
    cfo_intelligence,
    document_intelligence,
    financial_reporting,
    payables_receivables,
    tax_preparation,
)
from app.agents.base import Context
from app.agents.llm import Provider, ProviderError
from app.agents.store import Store, StoreError
from app.agents.validation import ValidationError

MAX_ATTEMPTS = 3
MONTH_END = ("payables_receivables", "financial_reporting", "tax_preparation", "audit_evidence")


def _month_end(ctx: Context) -> dict[str, Any]:
    for agent in MONTH_END:
        ctx.queue(agent, **{k: v for k, v in ctx.task["input"].items() if k.startswith("period_")})
    ctx.log("Month-end run queued", agents=list(MONTH_END))
    return {"queued": list(MONTH_END)}


AGENTS: dict[str, Callable[[Context], dict[str, Any]]] = {
    "document_intelligence": document_intelligence.run,
    "bookkeeping": bookkeeping.run,
    "bank_reconciliation": bank_reconciliation.run,
    "payables_receivables": payables_receivables.run,
    "financial_reporting": financial_reporting.run,
    "cfo_intelligence": cfo_intelligence.run,
    "tax_preparation": tax_preparation.run,
    "audit_evidence": audit_evidence.run,
    "orchestrator": _month_end,
}

# Errors that will not go away on a retry: the input or the books need a person.
PERMANENT = (ValidationError, ProviderError, ValueError, KeyError)


def _now() -> datetime:
    return datetime.now(UTC)


def run_task(store: Store, provider: Provider, task: dict[str, Any]) -> str:
    """Runs a claimed task. Returns its final status."""
    client = store.select("clients", id=f"eq.{task['client_id']}", select="*")[0]
    ctx = Context(store=store, provider=provider, task=task, client=client)
    started = _now()
    try:
        result = AGENTS[task["agent"]](ctx)
    except Exception as exc:  # noqa: BLE001 - every failure is recorded, none is swallowed
        _save_usage(store, provider, task)
        return _fail(store, task, exc)
    _save_usage(store, provider, task)

    store.update(
        "agent_tasks",
        {
            "status": "awaiting_review" if _waiting_for_person(store, task) else "succeeded",
            "output": result,
            "confidence": result.get("confidence"),
            "provider": provider.name,
            "finished_at": _now().isoformat(),
        },
        id=f"eq.{task['id']}",
    )
    for follow in ctx.follow_ups:
        agent = follow.pop("agent")
        store.insert(
            "agent_tasks",
            {
                "client_id": task["client_id"],
                "agent": agent,
                "parent_task_id": task["id"],
                "document_id": follow.pop("document_id", None),
                "input": follow,
                "created_by": task.get("created_by"),
                **ctx.stamp,
            },
        )
    store.log(
        task,
        "Finished",
        seconds=round((_now() - started).total_seconds(), 2),
        next=[f.get("agent") for f in ctx.follow_ups],
    )
    return "succeeded"


def _save_usage(store: Store, provider: Provider, task: dict) -> None:
    """Saves the AI calls this task made. A database without the usage table (before its update)
    loses only the count, never the task."""
    calls = list(getattr(provider, "usage", []))
    if not calls:
        return
    provider.usage.clear()
    rows = [
        {
            **call,
            "client_id": task["client_id"],
            "task_id": task["id"],
            "agent": task["agent"],
            "created_by": task.get("created_by"),
        }
        for call in calls
    ]
    try:
        store.insert("ai_usage", rows)
    except StoreError as exc:
        store.log(task, "AI use was not recorded", "warning", reason=str(exc)[:200], calls=len(rows))


def _waiting_for_person(store: Store, task: dict) -> bool:
    return bool(store.select("approvals", task_id=f"eq.{task['id']}", status="eq.pending", select="id", limit="1"))


def _fail(store: Store, task: dict, exc: Exception) -> str:
    message = str(exc) or exc.__class__.__name__
    temporary = isinstance(exc, (StoreError, httpx.HTTPError, TimeoutError, ConnectionError))
    if temporary and task["attempts"] < MAX_ATTEMPTS:
        delay = timedelta(seconds=15 * 2 ** task["attempts"])
        store.update(
            "agent_tasks",
            {"status": "queued", "error": message[:1000], "next_attempt_at": (_now() + delay).isoformat()},
            id=f"eq.{task['id']}",
        )
        store.log(
            task,
            f"Temporary failure; retrying in {int(delay.total_seconds())} seconds",
            "warning",
            error=message[:500],
            attempt=task["attempts"],
        )
        return "queued"

    store.update(
        "agent_tasks",
        {"status": "failed", "error": message[:1000], "finished_at": _now().isoformat()},
        id=f"eq.{task['id']}",
    )
    if task.get("document_id") and task["agent"] == "document_intelligence":
        store.update("documents", {"status": "failed"}, id=f"eq.{task['document_id']}")
    store.log(
        task, "Failed; a person needs to look", "error", error=message[:500], permanent=isinstance(exc, PERMANENT)
    )
    return "failed"
