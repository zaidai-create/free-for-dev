"""Agent 6: CFO Intelligence.

Answers management questions from the books. The figures are computed here, from posted
entries and open invoices; the AI only puts them into words. Every answer lists the records
it is based on, and is marked as analysis for a person to judge, not a verified fact.
"""

from collections import defaultdict
from datetime import date, timedelta
from typing import Any

from app.agents import ledger
from app.agents.base import Context, month_bounds
from app.agents.money import format_rupees
from app.agents.payables_receivables import aging
from app.agents.validation import check_grounded


def _facts(ctx: Context, intent: str) -> tuple[list[str], list[dict]]:
    """(sentences with the figures, references to the records behind them)."""
    start, end = month_bounds(ctx.today)
    refs: list[dict] = []
    if intent in ("profit", "revenue", "expenses", "top_expenses"):
        last_start, last_end = month_bounds(start - timedelta(days=1))
        lines: list[str] = []
        for label, a, b in (("This month so far", start, ctx.today), ("Last month", last_start, last_end)):
            pnl = ledger.profit_and_loss(ledger.balances(ctx.store, ctx.client_id, a, b))
            word = "profit" if pnl["net_profit_paisa"] >= 0 else "loss"
            lines.append(
                f"{label} ({a:%d/%m/%Y} to {b:%d/%m/%Y}): revenue {format_rupees(pnl['revenue_paisa'])}, "
                f"expenses {format_rupees(pnl['total_expenses_paisa'])}, {word} {format_rupees(abs(pnl['net_profit_paisa']))}."
            )
            refs.append({"type": "ledger", "label": f"Posted entries {a:%d/%m/%Y} to {b:%d/%m/%Y}"})
            if label == "Last month":
                for e in sorted(pnl["expenses"], key=lambda x: -x["amount_paisa"])[:3]:
                    lines.append(f"Last month {e['name']} ({e['code']}) was {format_rupees(e['amount_paisa'])}.")
                    refs.append({"type": "account", "label": f"{e['code']} {e['name']}"})
        drafts = ctx.store.select(
            "journal_entries",
            client_id=f"eq.{ctx.client_id}",
            status="eq.draft",
            entry_date=f"gte.{start.isoformat()}",
            select="total_paisa",
        )
        if drafts:
            lines.append(
                f"{len(drafts)} entries from this month ({format_rupees(sum(d['total_paisa'] for d in drafts))}) are "
                "still waiting for approval and are not counted yet."
            )
        return lines, refs

    invoices = ctx.store.select(
        "invoices", client_id=f"eq.{ctx.client_id}", status="in.(open,partially_paid)", deleted_at="is.null", select="*"
    )
    if intent == "overdue_receivables":
        rows = [
            r
            for r in aging([i for i in invoices if i["kind"] == "receivable"], ctx.today)["rows"]
            if r["days_overdue"] > 0
        ]
        if not rows:
            return ["No customer invoice is overdue today."], refs
        lines = [
            f"{len(rows)} customer invoices are overdue, {format_rupees(sum(r['outstanding_paisa'] for r in rows))} in total."
        ]
        for r in rows[:5]:
            lines.append(
                f"{r['counterparty']} owes {format_rupees(r['outstanding_paisa'])} on {r['number']}, {r['days_overdue']} days late."
            )
            refs.append({"type": "invoice", "label": r["number"], "id": r["id"]})
        return lines, refs
    if intent == "payables_due":
        rows = [r for r in aging([i for i in invoices if i["kind"] == "payable"], ctx.today)["rows"]]
        lines = [f"Open supplier bills total {format_rupees(sum(r['outstanding_paisa'] for r in rows))}."]
        for r in rows[:5]:
            lines.append(
                f"{r['counterparty']}: {format_rupees(r['outstanding_paisa'])} on {r['number']}, due {date.fromisoformat(r['due_date']):%d/%m/%Y}."
            )
            refs.append({"type": "invoice", "label": r["number"], "id": r["id"]})
        return lines, refs
    if intent == "top_customers":
        totals: dict[str, int] = defaultdict(int)
        for i in ctx.store.select(
            "invoices",
            client_id=f"eq.{ctx.client_id}",
            kind="eq.receivable",
            issue_date=f"gte.{(ctx.today - timedelta(days=180)).isoformat()}",
            select="counterparty,total_paisa",
        ):
            totals[i["counterparty"]] += i["total_paisa"]
        ranked = sorted(totals.items(), key=lambda kv: -kv[1])[:5]
        if not ranked:
            return ["No customer invoices in the last six months."], refs
        refs.append({"type": "invoices", "label": "Customer invoices, last 6 months"})
        return [f"{name}: {format_rupees(total)} invoiced in the last six months." for name, total in ranked] + [
            "Profit by customer needs cost per sale, which the books do not record yet."
        ], refs
    if intent == "cash_forecast":
        cash = sum(
            b.natural for b in ledger.balances(ctx.store, ctx.client_id, None, ctx.today) if b.code in ledger.CASH_CODES
        )
        next_start = end + timedelta(days=1)
        next_end = month_bounds(next_start)[1]
        due_in = sum(
            i["total_paisa"] - i["paid_paisa"]
            for i in invoices
            if i["kind"] == "receivable" and date.fromisoformat(i["due_date"]) <= next_end
        )
        due_out = sum(
            i["total_paisa"] - i["paid_paisa"]
            for i in invoices
            if i["kind"] == "payable" and date.fromisoformat(i["due_date"]) <= next_end
        )
        history = ledger.monthly(
            ctx.store, ctx.client_id, month_bounds(start - timedelta(days=85))[0], start - timedelta(days=1)
        )
        avg_expense = sum(m["expense"] for m in history.values()) // max(len(history), 1)
        forecast = cash + due_in - due_out - avg_expense
        refs += [
            {"type": "ledger", "label": "Cash and bank balances"},
            {"type": "invoices", "label": f"Open invoices due by {next_end:%d/%m/%Y}"},
            {"type": "ledger", "label": "Average monthly expenses, last 3 months"},
        ]
        return [
            f"Cash and bank today: {format_rupees(cash)}.",
            f"Customers owe {format_rupees(due_in)} due by {next_end:%d/%m/%Y}; supplier bills due by then: {format_rupees(due_out)}.",
            f"Average monthly expenses over the last three months: {format_rupees(avg_expense)}.",
            f"If customers pay on time and spending stays average, cash at {next_end:%d/%m/%Y} would be about {format_rupees(forecast)}. "
            "This is an estimate, not a promise.",
        ], refs
    return [
        "I can answer questions about profit, revenue, expenses, overdue customers, bills due and cash needs."
    ], refs


def run(ctx: Context) -> dict[str, Any]:
    question = (ctx.task["input"].get("question") or "").strip()
    if not question:
        raise ValueError("Ask a question first.")
    intent = ctx.provider.classify_question(question).intent
    lines, refs = _facts(ctx, intent)
    answer = ctx.provider.write_narrative(f"Answer the owner's question: {question}", {"summary_lines": lines}).text
    if invented := check_grounded(answer, " ".join(lines)):
        ctx.log("Answer used figures not in the books; replaced with the plain figures", "warning", figures=invented)
        answer = " ".join(lines)
    body = {
        "question": question,
        "intent": intent,
        "answer": answer,
        "figures": lines,
        "references": refs,
        "note": "Analysis from posted records. A person should judge it before acting.",
    }
    ctx.output("cfo_intelligence", "cfo_answer", question[:120], body, end=ctx.today)
    ctx.log("Answered a management question", intent=intent)
    return {"intent": intent, "answer": answer, "references": len(refs)}
