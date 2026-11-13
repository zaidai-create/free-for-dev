"""Financial statements computed from posted journal lines, and nothing else.

These are the only figures the Reporting, CFO and Tax agents use. The AI never produces a
number here; it may only describe the numbers these functions return.
"""

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from app.agents.store import Store

CASH_CODES = ("1100", "1110")
CURRENT_ASSET_MAX = "1499"


@dataclass
class Balance:
    code: str
    name: str
    type: str
    debit: int
    credit: int

    @property
    def natural(self) -> int:
        """Positive in the account's normal direction."""
        net = self.debit - self.credit
        return net if self.type in ("asset", "expense") else -net


def balances(store: Store, client_id: str, start: date | None, end: date) -> list[Balance]:
    rows = store.rpc(
        "ledger_monthly",
        {"p_client_id": client_id, "p_from": start.isoformat() if start else None, "p_to": end.isoformat()},
    )
    totals: dict[str, Balance] = {}
    for r in rows:
        b = totals.setdefault(r["account_code"], Balance(r["account_code"], r["account_name"], r["account_type"], 0, 0))
        b.debit += int(r["debit_paisa"])
        b.credit += int(r["credit_paisa"])
    return sorted(totals.values(), key=lambda b: b.code)


def monthly(store: Store, client_id: str | None, start: date, end: date) -> dict[str, dict[str, int]]:
    """{'2026-10-01': {'income': .., 'expense': ..}} for charts and trends."""
    rows = store.rpc(
        "ledger_monthly",
        {"p_client_id": client_id, "p_from": start.isoformat(), "p_to": end.isoformat()},
    )
    out: dict[str, dict[str, int]] = defaultdict(lambda: {"income": 0, "expense": 0})
    for r in rows:
        if r["account_type"] == "income":
            out[r["month"]]["income"] += int(r["credit_paisa"]) - int(r["debit_paisa"])
        elif r["account_type"] == "expense":
            out[r["month"]]["expense"] += int(r["debit_paisa"]) - int(r["credit_paisa"])
    return dict(sorted(out.items()))


def profit_and_loss(items: list[Balance]) -> dict[str, Any]:
    income = [b for b in items if b.type == "income" and b.natural]
    expenses = [b for b in items if b.type == "expense" and b.natural]
    revenue = sum(b.natural for b in income)
    cost_of_sales = sum(b.natural for b in expenses if b.code == "5100")
    total_expenses = sum(b.natural for b in expenses)
    net = revenue - total_expenses
    return {
        "income": [{"code": b.code, "name": b.name, "amount_paisa": b.natural} for b in income],
        "expenses": [{"code": b.code, "name": b.name, "amount_paisa": b.natural} for b in expenses],
        "revenue_paisa": revenue,
        "cost_of_sales_paisa": cost_of_sales,
        "gross_profit_paisa": revenue - cost_of_sales,
        "total_expenses_paisa": total_expenses,
        "net_profit_paisa": net,
    }


def balance_sheet(items: list[Balance]) -> dict[str, Any]:
    assets = [b for b in items if b.type == "asset" and b.natural]
    liabilities = [b for b in items if b.type == "liability" and b.natural]
    equity = [b for b in items if b.type == "equity" and b.natural]
    earnings = sum(b.natural for b in items if b.type == "income") - sum(
        b.natural for b in items if b.type == "expense"
    )
    total_assets = sum(b.natural for b in assets)
    total_liabilities = sum(b.natural for b in liabilities)
    total_equity = sum(b.natural for b in equity) + earnings
    current_assets = sum(b.natural for b in assets if b.code <= CURRENT_ASSET_MAX)
    return {
        "assets": [{"code": b.code, "name": b.name, "amount_paisa": b.natural} for b in assets],
        "liabilities": [{"code": b.code, "name": b.name, "amount_paisa": b.natural} for b in liabilities],
        "equity": [{"code": b.code, "name": b.name, "amount_paisa": b.natural} for b in equity],
        "retained_profit_paisa": earnings,
        "total_assets_paisa": total_assets,
        "total_liabilities_paisa": total_liabilities,
        "total_equity_paisa": total_equity,
        "current_assets_paisa": current_assets,
        "balances": total_assets == total_liabilities + total_equity,
    }


def trial_balance_ok(items: list[Balance]) -> bool:
    return sum(b.debit for b in items) == sum(b.credit for b in items)


CASH_HEADINGS = {
    "1200": "Received from customers",
    "4100": "Cash sales",
    "4900": "Other income received",
    "2100": "Paid to suppliers",
    "1500": "Bought fixed assets",
    "3100": "Capital from owners",
    "2200": "Sales tax paid",
    "2210": "Withholding tax paid",
    "1400": "Advance tax paid",
}


def cash_flow(store: Store, client_id: str, start: date, end: date) -> dict[str, Any]:
    """Direct method: every posted entry that touched cash or bank, grouped by its other side."""
    opening = sum(
        b.natural for b in balances(store, client_id, None, start - timedelta(days=1)) if b.code in CASH_CODES
    )
    entries = store.select(
        "journal_entries",
        client_id=f"eq.{client_id}",
        status="in.(posted,reversed)",
        entry_date=f"gte.{start.isoformat()}",
        select="id,entry_date,journal_lines(debit_paisa,credit_paisa,accounts(code,name,type))",
        **{"and": f"(entry_date.lte.{end.isoformat()})"},
    )
    flows: dict[str, int] = defaultdict(int)
    for e in entries:
        lines = e["journal_lines"]
        cash = sum(ln["debit_paisa"] - ln["credit_paisa"] for ln in lines if ln["accounts"]["code"] in CASH_CODES)
        if cash == 0:
            continue
        others = [ln for ln in lines if ln["accounts"]["code"] not in CASH_CODES]
        if not others:
            continue  # a transfer between cash and bank
        main = max(others, key=lambda ln: ln["debit_paisa"] + ln["credit_paisa"])["accounts"]
        heading = CASH_HEADINGS.get(main["code"]) or (
            "Paid for expenses" if main["type"] == "expense" else f"Other: {main['name']}"
        )
        flows[heading] += cash
    movement = sum(flows.values())
    return {
        "opening_cash_paisa": opening,
        "lines": [
            {"label": k, "amount_paisa": v} for k, v in sorted(flows.items(), key=lambda kv: kv[1], reverse=True)
        ],
        "net_movement_paisa": movement,
        "closing_cash_paisa": opening + movement,
    }
