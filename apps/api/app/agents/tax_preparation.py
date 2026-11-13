"""Agent 7: Tax Preparation.

Prepares a draft tax workpaper for a period from posted entries and the tax rules the
firm's Chartered Accountant has approved. It does not know any tax rate by itself: a rule
without an approved rate is listed as "not calculated". It never files anything; the
workpaper goes to the Approval Center for the CA.
"""

from datetime import date
from typing import Any

from app.agents import ledger
from app.agents.base import Context
from app.agents.financial_reporting import period_from
from app.agents.money import format_rupees


def _rate_of(amount: int, basis_points: int) -> int:
    """amount x rate, rounded half up to the paisa, in integers."""
    return (amount * basis_points + 5000) // 10000


def run(ctx: Context) -> dict[str, Any]:
    start, end = period_from(ctx)
    period = {b.code: b for b in ledger.balances(ctx.store, ctx.client_id, start, end)}

    figures: list[dict] = []
    output_tax = period["2200"].natural if "2200" in period else 0
    input_tax = period["1410"].natural if "1410" in period else 0
    figures += [
        {"label": "Output sales tax charged (from posted sales)", "amount_paisa": output_tax, "source": "Account 2200"},
        {
            "label": "Input sales tax on purchases (from posted bills)",
            "amount_paisa": input_tax,
            "source": "Account 1410",
        },
        {"label": "Net sales tax (output minus input)", "amount_paisa": output_tax - input_tax, "source": "Calculated"},
    ]

    rules = ctx.store.select(
        "tax_rules",
        select="*",
        effective_from=f"lte.{end.isoformat()}",
        **{"or": f"(client_id.eq.{ctx.client_id},client_id.is.null)"},
    )
    flags: list[str] = []
    for rule in rules:
        if rule["effective_to"] and date.fromisoformat(rule["effective_to"]) < start:
            continue
        if rule["status"] != "approved":
            flags.append(f"Rule '{rule['name']}' is not approved by the CA, so it was not calculated.")
            continue
        if rule["tax_kind"] != "withholding":
            continue
        base = sum(period[c].natural for c in rule["applies_to_account_codes"] if c in period)
        figures.append(
            {
                "label": f"{rule['name']} at {rule['rate_basis_points'] / 100:g}% on {format_rupees(base)}",
                "amount_paisa": _rate_of(base, rule["rate_basis_points"]),
                "source": f"Rule {rule['code']} ({rule['source_note']})",
            }
        )

    entries = ctx.store.select(
        "journal_entries",
        client_id=f"eq.{ctx.client_id}",
        status="eq.posted",
        entry_date=f"gte.{start.isoformat()}",
        select="id,memo,entry_date,total_paisa,source_document_id,reversal_of",
        **{"and": f"(entry_date.lte.{end.isoformat()})"},
    )
    missing = [
        {"entry_id": e["id"], "memo": e["memo"], "date": e["entry_date"], "amount_paisa": e["total_paisa"]}
        for e in entries
        if not e["source_document_id"] and not e["reversal_of"]
    ]
    unread = ctx.store.select(
        "documents", client_id=f"eq.{ctx.client_id}", status="in.(needs_review,failed)", select="original_filename"
    )
    missing += [{"memo": f"Document not yet read: {d['original_filename']}"} for d in unread]
    if ctx.materiality and entries:
        cash_lines = ctx.store.select(
            "journal_lines",
            client_id=f"eq.{ctx.client_id}",
            entry_id=f"in.({','.join(e['id'] for e in entries)})",
            select="entry_id,debit_paisa,credit_paisa,accounts!inner(code)",
            **{"accounts.code": "eq.1100"},
        )
        memo_of = {e["id"]: e["memo"] for e in entries}
        for cl in cash_lines:
            amount = cl["debit_paisa"] or cl["credit_paisa"]
            if amount >= ctx.materiality:
                flags.append(
                    f"Large cash transaction for professional review: {memo_of[cl['entry_id']]} {format_rupees(amount)}."
                )
    if not any(r["status"] == "approved" for r in rules):
        flags.append("No tax rules are approved yet. Only sales tax recorded in the books is shown.")

    deadlines = ctx.store.select(
        "compliance_deadlines",
        client_id=f"eq.{ctx.client_id}",
        done_at="is.null",
        select="title,due_date",
        order="due_date",
    )
    workpaper = ctx.store.insert(
        "tax_workpapers",
        {
            "client_id": ctx.client_id,
            "task_id": ctx.task["id"],
            "title": f"Draft tax workpaper {start:%d/%m/%Y} to {end:%d/%m/%Y}",
            "figures": figures,
            "missing_documents": missing,
            "review_flags": flags,
            "created_by": ctx.task.get("created_by"),
        },
    )[0]
    ctx.approval(
        "tax_workpaper",
        workpaper["id"],
        f"Review draft tax workpaper for {start:%B %Y}: net sales tax {format_rupees(output_tax - input_tax)}",
        "high" if flags or missing else "medium",
    )
    ctx.log(
        "Draft tax workpaper prepared",
        figures=len(figures),
        missing=len(missing),
        flags=len(flags),
        deadlines=len(deadlines),
    )
    return {
        "workpaper_id": workpaper["id"],
        "net_sales_tax_paisa": output_tax - input_tax,
        "missing_documents": len(missing),
        "review_flags": len(flags),
        "upcoming_deadlines": deadlines[:5],
    }
