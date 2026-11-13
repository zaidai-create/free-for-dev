"""Agent 4: Accounts Payable and Receivable.

Ages what customers owe and what the client owes, lists what is overdue and drafts polite
reminders. A reminder is only a draft: a person approves it and sends it. Payments are never
made by this agent.
"""

from datetime import date, timedelta
from typing import Any

from app.agents.base import Context
from app.agents.money import format_rupees

BUCKETS = (
    ("Not yet due", None, 0),
    ("1-30 days", 1, 30),
    ("31-60 days", 31, 60),
    ("61-90 days", 61, 90),
    ("Over 90 days", 91, None),
)


def bucket(days_overdue: int) -> str:
    for label, low, high in BUCKETS:
        if (low is None and days_overdue <= 0) or (
            low is not None and days_overdue >= low and (high is None or days_overdue <= high)
        ):
            return label
    return BUCKETS[-1][0]


def aging(invoices: list[dict], today: date) -> dict[str, Any]:
    rows, totals = [], {label: 0 for label, _, _ in BUCKETS}
    for inv in invoices:
        outstanding = inv["total_paisa"] - inv["paid_paisa"]
        if outstanding <= 0:
            continue
        days = (today - date.fromisoformat(inv["due_date"])).days
        label = bucket(days)
        totals[label] += outstanding
        rows.append(
            {
                "id": inv["id"],
                "number": inv["number"],
                "counterparty": inv["counterparty"],
                "issue_date": inv["issue_date"],
                "due_date": inv["due_date"],
                "outstanding_paisa": outstanding,
                "days_overdue": max(days, 0),
                "bucket": label,
            }
        )
    rows.sort(key=lambda r: (-r["days_overdue"], -r["outstanding_paisa"]))
    return {
        "rows": rows,
        "buckets": totals,
        "total_paisa": sum(totals.values()),
        "overdue_paisa": sum(v for k, v in totals.items() if k != "Not yet due"),
    }


def run(ctx: Context) -> dict[str, Any]:
    invoices = ctx.store.select(
        "invoices", client_id=f"eq.{ctx.client_id}", status="in.(open,partially_paid)", deleted_at="is.null", select="*"
    )
    receivable = aging([i for i in invoices if i["kind"] == "receivable"], ctx.today)
    payable = aging([i for i in invoices if i["kind"] == "payable"], ctx.today)
    due_soon = [r for r in payable["rows"] if 0 <= (date.fromisoformat(r["due_date"]) - ctx.today).days <= 14]

    recent = ctx.store.select(
        "reminder_drafts",
        client_id=f"eq.{ctx.client_id}",
        status="in.(draft,approved)",
        created_at=f"gte.{(ctx.today - timedelta(days=7)).isoformat()}",
        select="invoice_id",
    )
    already = {r["invoice_id"] for r in recent}
    drafted = []
    for row in receivable["rows"]:
        if row["days_overdue"] <= 0 or row["id"] in already:
            continue
        facts = {
            "client_name": ctx.client["legal_name"] or ctx.client["name"],
            "customer": row["counterparty"],
            "invoice_number": row["number"],
            "issue_date": date.fromisoformat(row["issue_date"]).strftime("%d/%m/%Y"),
            "due_date": date.fromisoformat(row["due_date"]).strftime("%d/%m/%Y"),
            "amount_due": format_rupees(row["outstanding_paisa"]),
            "days_overdue": row["days_overdue"],
        }
        reminder = ctx.provider.draft_reminder(facts)
        draft = ctx.store.insert(
            "reminder_drafts",
            {
                "client_id": ctx.client_id,
                "invoice_id": row["id"],
                "task_id": ctx.task["id"],
                "subject": reminder.subject[:200],
                "body": reminder.body,
                "created_by": ctx.task.get("created_by"),
            },
        )[0]
        ctx.approval(
            "reminder",
            draft["id"],
            f"Send reminder to {row['counterparty']}: {row['number']}, {facts['amount_due']}, "
            f"{row['days_overdue']} days overdue",
            "high" if row["days_overdue"] > 60 else "medium",
        )
        drafted.append(row["number"])

    body = {
        "as_of": ctx.today.isoformat(),
        "receivable": receivable,
        "payable": payable,
        "payables_due_in_14_days": due_soon,
        "reminders_drafted": drafted,
    }
    ctx.output("payables_receivables", "aging_report", f"Aging report {ctx.today:%d/%m/%Y}", body, end=ctx.today)
    ctx.log(
        "Aging report ready",
        receivable=receivable["total_paisa"],
        payable=payable["total_paisa"],
        reminders=len(drafted),
    )
    return {
        "receivable_paisa": receivable["total_paisa"],
        "receivable_overdue_paisa": receivable["overdue_paisa"],
        "payable_paisa": payable["total_paisa"],
        "payable_overdue_paisa": payable["overdue_paisa"],
        "reminders_drafted": len(drafted),
    }
