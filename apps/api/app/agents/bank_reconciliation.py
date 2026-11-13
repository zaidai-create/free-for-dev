"""Agent 3: Bank Reconciliation.

Matches bank statement lines to open invoices and bills, proposes each match for a person to
confirm, and reports what is left: lines with no record, possible duplicates, amount and date
differences, and invoices still waiting for money.
"""

import re
from datetime import date
from typing import Any

from app.agents.base import Context, month_bounds
from app.agents.money import format_rupees

DATE_WINDOW = 45  # days either side of the invoice or due date
NEAR_AMOUNT = 0.01  # 1% difference still counts as a possible match (bank charges, rounding)
STOPWORDS = {"pvt", "ltd", "limited", "the", "and", "co", "company", "smc", "traders", "&"}


def _tokens(text: str) -> set[str]:
    return {t for t in re.findall(r"[a-z0-9]+", text.lower()) if len(t) > 2 and t not in STOPWORDS}


def score(txn: dict, invoice: dict) -> tuple[float, int, int, list[str]] | None:
    """How likely a bank line pays an invoice: (confidence, amount diff, date diff, reasons)."""
    outstanding = invoice["total_paisa"] - invoice["paid_paisa"]
    amount = abs(txn["amount_paisa"])
    diff = amount - outstanding
    if outstanding <= 0 or abs(diff) > outstanding * NEAR_AMOUNT:
        return None
    txn_day = date.fromisoformat(txn["txn_date"])
    days = min(abs((txn_day - date.fromisoformat(invoice[k])).days) for k in ("issue_date", "due_date"))
    if days > DATE_WINDOW or txn_day < date.fromisoformat(invoice["issue_date"]):
        return None

    reasons = ["exact amount" if diff == 0 else f"amount differs by {format_rupees(abs(diff))}"]
    confidence = 0.7 if diff == 0 else 0.5
    text = f"{txn['description']} {txn.get('reference') or ''}"
    if invoice["number"].lower() in text.lower():
        confidence += 0.2
        reasons.append(f"mentions {invoice['number']}")
    if _tokens(invoice["counterparty"]) & _tokens(text):
        confidence += 0.15
        reasons.append(f"names {invoice['counterparty']}")
    confidence -= min(days, DATE_WINDOW) / 300
    return round(min(confidence, 0.99), 3), diff, days, reasons


def run(ctx: Context) -> dict[str, Any]:
    filters: dict[str, str] = {"client_id": f"eq.{ctx.client_id}", "status": "eq.unmatched"}
    if doc := ctx.task["input"].get("statement_document_id"):
        filters["document_id"] = f"eq.{doc}"
    txns = ctx.store.select("bank_transactions", select="*", order="txn_date,id", **filters)
    invoices = ctx.store.select(
        "invoices",
        client_id=f"eq.{ctx.client_id}",
        status="in.(open,partially_paid)",
        deleted_at="is.null",
        select="*",
    )
    proposed_ids = {
        m["bank_transaction_id"]
        for m in ctx.store.select(
            "bank_matches", client_id=f"eq.{ctx.client_id}", status="eq.proposed", select="bank_transaction_id"
        )
    }

    used_invoices: set[str] = set()
    matched, exceptions, duplicates = [], [], []
    seen: dict[tuple, str] = {}
    for txn in txns:
        signature = (txn["txn_date"], txn["amount_paisa"], txn["description"].lower())
        if signature in seen:
            duplicates.append(txn)
            ctx.store.update(
                "bank_transactions",
                {"status": "exception", "note": "Possible duplicate of another line on the same day"},
                id=f"eq.{txn['id']}",
            )
            continue
        seen[signature] = txn["id"]
        if txn["id"] in proposed_ids:
            continue

        kind = "receivable" if txn["amount_paisa"] > 0 else "payable"
        candidates = []
        for inv in invoices:
            if inv["kind"] != kind or inv["id"] in used_invoices:
                continue
            if (result := score(txn, inv)) is not None:
                candidates.append((result, inv))
        if not candidates:
            exceptions.append(txn)
            note = "No open invoice or bill matches this amount and date"
            ctx.store.update("bank_transactions", {"status": "exception", "note": note}, id=f"eq.{txn['id']}")
            continue

        (confidence, diff, days, reasons), inv = max(candidates, key=lambda c: c[0][0])
        used_invoices.add(inv["id"])
        match = ctx.store.insert(
            "bank_matches",
            {
                "client_id": ctx.client_id,
                "bank_transaction_id": txn["id"],
                "invoice_id": inv["id"],
                "task_id": ctx.task["id"],
                "confidence": confidence,
                "amount_difference_paisa": diff,
                "date_difference_days": days,
                "reasoning": "; ".join(reasons),
                "created_by": ctx.task.get("created_by"),
            },
        )[0]
        direction = "received from" if kind == "receivable" else "paid to"
        risk = "low" if diff == 0 and confidence >= 0.85 else "medium"
        ctx.approval(
            "bank_match",
            match["id"],
            f"{format_rupees(abs(txn['amount_paisa']))} {direction} {inv['counterparty']} on "
            f"{date.fromisoformat(txn['txn_date']):%d/%m/%Y} matches {inv['number']}",
            risk,
        )
        matched.append(
            {
                "transaction": txn["id"],
                "invoice": inv["number"],
                "confidence": confidence,
                "amount_difference_paisa": diff,
                "date_difference_days": days,
            }
        )

    # Missing payments: invoices past due with nothing proposed against them.
    overdue = [
        {
            "number": i["number"],
            "counterparty": i["counterparty"],
            "kind": i["kind"],
            "outstanding_paisa": i["total_paisa"] - i["paid_paisa"],
            "due_date": i["due_date"],
        }
        for i in invoices
        if i["id"] not in used_invoices and date.fromisoformat(i["due_date"]) < ctx.today
    ]

    all_lines = ctx.store.select("bank_transactions", client_id=f"eq.{ctx.client_id}", select="status,txn_date")
    total = len(all_lines)
    done = sum(1 for t in all_lines if t["status"] in ("matched", "ignored"))
    pending = len(proposed_ids) + len(matched)
    completion = round(done / total, 3) if total else 1.0
    start, end = month_bounds(ctx.today)
    body = {
        "lines_checked": len(txns),
        "proposed_matches": matched,
        "exceptions": [
            {"date": t["txn_date"], "description": t["description"], "amount_paisa": t["amount_paisa"]}
            for t in exceptions
        ],
        "possible_duplicates": [
            {"date": t["txn_date"], "description": t["description"], "amount_paisa": t["amount_paisa"]}
            for t in duplicates
        ],
        "missing_payments": overdue,
        "reconciled_lines": done,
        "awaiting_confirmation": pending,
        "total_lines": total,
        "completion": completion,
    }
    ctx.output("bank_reconciliation", "reconciliation_summary", "Bank reconciliation", body, start, end)
    ctx.log(
        "Reconciliation run finished",
        matched=len(matched),
        exceptions=len(exceptions),
        duplicates=len(duplicates),
        completion=completion,
    )
    return {k: body[k] for k in ("lines_checked", "reconciled_lines", "awaiting_confirmation", "completion")} | {
        "proposed": len(matched),
        "exceptions": len(exceptions),
        "duplicates": len(duplicates),
    }
