"""Agent 5: Financial Reporting.

Builds the profit and loss, balance sheet, cash flow, KPIs and a comparison with the previous
period, all from posted ledger lines. The written commentary may only repeat figures that the
statements contain; an answer that brings in a number of its own is replaced by a plain
summary.
"""

from datetime import date
from typing import Any

from app.agents import ledger
from app.agents.base import Context, month_bounds, previous_period
from app.agents.money import format_rupees
from app.agents.validation import ValidationError, check_grounded


def period_from(ctx: Context) -> tuple[date, date]:
    data = ctx.task["input"]
    if data.get("period_start") and data.get("period_end"):
        return date.fromisoformat(data["period_start"]), date.fromisoformat(data["period_end"])
    return month_bounds(ctx.today)


def _pct(part: int, whole: int) -> float | None:
    return round(part * 100 / whole, 1) if whole else None


def _change(label: str, now: int, before: int) -> str | None:
    if now == before:
        return None
    direction = "up" if now > before else "down"
    return f"{label} {direction} from {format_rupees(before)} to {format_rupees(now)}."


def build(ctx: Context, start: date, end: date) -> dict[str, Any]:
    period = ledger.balances(ctx.store, ctx.client_id, start, end)
    to_date = ledger.balances(ctx.store, ctx.client_id, None, end)
    if not ledger.trial_balance_ok(to_date):
        raise ValidationError("The ledger does not balance; reports were not produced.")
    pnl = ledger.profit_and_loss(period)
    sheet = ledger.balance_sheet(to_date)
    if not sheet["balances"]:
        raise ValidationError("The balance sheet does not balance; reports were not produced.")
    cash = ledger.cash_flow(ctx.store, ctx.client_id, start, end)

    prev_start, prev_end = previous_period(start, end)
    prev = ledger.profit_and_loss(ledger.balances(ctx.store, ctx.client_id, prev_start, prev_end))
    current_liabilities = sum(i["amount_paisa"] for i in sheet["liabilities"] if i["code"] < "2500")
    kpis = {
        "revenue_paisa": pnl["revenue_paisa"],
        "net_profit_paisa": pnl["net_profit_paisa"],
        "gross_margin_pct": _pct(pnl["gross_profit_paisa"], pnl["revenue_paisa"]),
        "net_margin_pct": _pct(pnl["net_profit_paisa"], pnl["revenue_paisa"]),
        "current_ratio": round(sheet["current_assets_paisa"] / current_liabilities, 2) if current_liabilities else None,
        "cash_paisa": cash["closing_cash_paisa"],
    }
    comparison = {
        "previous_start": prev_start.isoformat(),
        "previous_end": prev_end.isoformat(),
        "revenue_paisa": prev["revenue_paisa"],
        "total_expenses_paisa": prev["total_expenses_paisa"],
        "net_profit_paisa": prev["net_profit_paisa"],
    }

    summary = [
        f"Revenue was {format_rupees(pnl['revenue_paisa'])} and expenses {format_rupees(pnl['total_expenses_paisa'])}, "
        f"so the {'profit' if pnl['net_profit_paisa'] >= 0 else 'loss'} was {format_rupees(abs(pnl['net_profit_paisa']))}.",
    ]
    for label, now, before in (
        ("Revenue", pnl["revenue_paisa"], prev["revenue_paisa"]),
        ("Expenses", pnl["total_expenses_paisa"], prev["total_expenses_paisa"]),
    ):
        if (line := _change(label, now, before)) is not None:
            summary.append(line)
    biggest = max(pnl["expenses"], key=lambda e: e["amount_paisa"], default=None)
    if biggest:
        summary.append(f"The largest expense was {biggest['name']} at {format_rupees(biggest['amount_paisa'])}.")
    summary.append(f"Cash and bank closed at {format_rupees(cash['closing_cash_paisa'])}.")

    facts = {"summary_lines": summary}
    narrative = ctx.provider.write_narrative(
        "Explain the most important movements in this month's management accounts.", facts
    ).text
    invented = check_grounded(narrative, " ".join(summary))
    if invented:
        ctx.log(
            "Commentary used figures not in the accounts; replaced with the plain summary", "warning", figures=invented
        )
        narrative = " ".join(summary)

    return {
        "profit_and_loss": pnl,
        "balance_sheet": sheet,
        "cash_flow": cash,
        "kpis": kpis,
        "comparison": comparison,
        "commentary": narrative,
        "summary_lines": summary,
        "basis": "Posted journal entries only. Drafts awaiting approval are not included.",
    }


def run(ctx: Context) -> dict[str, Any]:
    start, end = period_from(ctx)
    report = build(ctx, start, end)
    ctx.output(
        "financial_reporting",
        "management_accounts",
        f"Management accounts {start:%d/%m/%Y} to {end:%d/%m/%Y}",
        report,
        start,
        end,
    )
    ctx.log(
        "Management accounts ready", revenue=report["kpis"]["revenue_paisa"], profit=report["kpis"]["net_profit_paisa"]
    )
    return {"period_start": start.isoformat(), "period_end": end.isoformat(), **report["kpis"]}
