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
from app.agents.validation import check_balanced

DATE_WINDOW = 45  # days either side of the invoice or due date
NEAR_AMOUNT = 0.01  # 1% difference still counts as a possible match (bank charges, rounding)
BANK, RECEIVABLES, PAYABLES, BANK_CHARGES, OTHER_INCOME = "1110", "1200", "2100", "5500", "4900"
# Words that appear in bank narrations or many business names and so identify nobody.
STOPWORDS = {
    "pvt",
    "private",
    "ltd",
    "limited",
    "the",
    "and",
    "co",
    "company",
    "smc",
    "traders",
    "&",
    "bank",
    "service",
    "services",
    "charges",
    "charge",
    "transfer",
    "funds",
    "fund",
    "ibft",
    "from",
    "payment",
    "inv",
    "invoice",
    "stores",
    "store",
    "market",
    "media",
    "solutions",
    "trading",
    "karachi",
    "lahore",
    "islamabad",
    "pakistan",
    "staff",
    "salary",
    "cash",
    "online",
}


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

    chart = ctx.accounts()
    by_code = {a["code"]: a for a in chart}
    if BANK not in by_code:
        raise ValueError("The chart of accounts has no bank account (1110).")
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
            if (proposal := _propose_bank_entry(ctx, txn, by_code, chart)) is not None:
                (exceptions if "exception" in proposal else matched).append(
                    txn if "exception" in proposal else proposal
                )
                continue
            exceptions.append(txn)
            note = "No open invoice or bill matches this amount and date"
            ctx.store.update("bank_transactions", {"status": "exception", "note": note}, id=f"eq.{txn['id']}")
            continue

        (confidence, diff, days, reasons), inv = max(candidates, key=lambda c: c[0][0])
        used_invoices.add(inv["id"])
        settlement = _settlement_entry(ctx, txn, inv, diff, by_code)
        match = ctx.store.insert(
            "bank_matches",
            {
                "client_id": ctx.client_id,
                "bank_transaction_id": txn["id"],
                "invoice_id": inv["id"],
                "settlement_entry_id": settlement,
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


def _draft(ctx: Context, when: str, memo: str, lines: list[dict], reasoning: str, confidence: float) -> str:
    total = check_balanced(lines)
    entry = ctx.store.insert(
        "journal_entries",
        {
            "client_id": ctx.client_id,
            "entry_date": when,
            "memo": memo[:200],
            "task_id": ctx.task["id"],
            "reasoning": reasoning,
            "confidence": confidence,
            "total_paisa": total,
            "created_by": ctx.task.get("created_by"),
            **ctx.stamp,
        },
    )[0]
    ctx.store.insert(
        "journal_lines",
        [
            {
                **line,
                "entry_id": entry["id"],
                "client_id": ctx.client_id,
                "line_no": n,
                "created_by": ctx.task.get("created_by"),
            }
            for n, line in enumerate(lines, start=1)
        ],
    )
    return entry["id"]


def _settlement_entry(ctx: Context, txn: dict, inv: dict, diff: int, by_code: dict) -> str:
    """Dr Bank / Cr Receivables for money in; Dr Payables / Cr Bank for money out.

    A small difference (within tolerance) goes to bank charges when less arrived or was
    paid out than the invoice said, and to other income when more did.
    """
    amount = abs(txn["amount_paisa"])
    outstanding = amount - diff

    def line(code: str, debit: int = 0, credit: int = 0) -> dict:
        return {
            "account_id": by_code[code]["id"],
            "debit_paisa": debit,
            "credit_paisa": credit,
            "description": txn["description"][:120],
        }

    if inv["kind"] == "receivable":
        lines = [line(BANK, debit=amount), line(RECEIVABLES, credit=outstanding)]
        if diff < 0:
            lines.append(line(BANK_CHARGES, debit=-diff))
        elif diff > 0:
            lines.append(line(OTHER_INCOME, credit=diff))
        memo = f"Receipt from {inv['counterparty']} against {inv['number']}"
    else:
        lines = [line(PAYABLES, debit=outstanding), line(BANK, credit=amount)]
        if diff > 0:
            lines.append(line(BANK_CHARGES, debit=diff))
        elif diff < 0:
            lines.append(line(OTHER_INCOME, credit=-diff))
        memo = f"Payment to {inv['counterparty']} against {inv['number']}"
    return _draft(ctx, txn["txn_date"], memo, lines, f"Bank line '{txn['description']}' settles {inv['number']}.", 0.95)


def _propose_bank_entry(ctx: Context, txn: dict, by_code: dict, chart: list[dict]) -> dict | None:
    """A bank line with no invoice behind it (salaries, bank charges): propose the entry when
    the account is clear, so a reviewer can approve it in one step."""
    known = {
        token
        for inv in ctx.store.select("invoices", client_id=f"eq.{ctx.client_id}", select="counterparty")
        for token in _tokens(inv["counterparty"])
    }
    if known & _tokens(txn["description"]):
        # A known customer or supplier with no open invoice: a missing invoice or a double
        # payment. Never book it as a new expense; a person must look.
        ctx.store.update(
            "bank_transactions",
            {
                "status": "exception",
                "note": "Known party but no open invoice: check for a missing or already-paid invoice",
            },
            id=f"eq.{txn['id']}",
        )
        return {
            "transaction": txn["id"],
            "exception": "known party, no open invoice",
            "confidence": 0,
            "amount_difference_paisa": 0,
            "date_difference_days": 0,
        }
    choice = ctx.provider.choose_account(
        {"description": txn["description"], "issued_by_client": False},
        [{"code": a["code"], "name": a["name"], "type": a["type"]} for a in chart],
    )
    account = by_code.get(choice.account_code)
    if account is None or choice.confidence < 0.85 or account["type"] not in ("expense", "income"):
        return None
    amount = abs(txn["amount_paisa"])
    money_in = txn["amount_paisa"] > 0
    bank = {
        "account_id": by_code[BANK]["id"],
        "description": txn["description"][:120],
        "debit_paisa": amount if money_in else 0,
        "credit_paisa": 0 if money_in else amount,
    }
    other = {
        "account_id": account["id"],
        "description": txn["description"][:120],
        "debit_paisa": 0 if money_in else amount,
        "credit_paisa": amount if money_in else 0,
    }
    entry = _draft(
        ctx,
        txn["txn_date"],
        f"{account['name']}: {txn['description']}",
        [bank, other] if money_in else [other, bank],
        choice.reasoning,
        round(choice.confidence, 3),
    )
    match = ctx.store.insert(
        "bank_matches",
        {
            "client_id": ctx.client_id,
            "bank_transaction_id": txn["id"],
            "journal_entry_id": entry,
            "settlement_entry_id": entry,
            "task_id": ctx.task["id"],
            "confidence": round(choice.confidence, 3),
            "reasoning": f"No invoice; proposed a new entry to {account['name']}. {choice.reasoning}",
            "created_by": ctx.task.get("created_by"),
            **ctx.stamp,
        },
    )[0]
    ctx.approval(
        "bank_match",
        match["id"],
        f"New entry from bank: {txn['description'][:60]}, {format_rupees(amount)} to {account['name']}",
        "low" if ctx.materiality == 0 or amount < ctx.materiality else "high",
    )
    return {
        "transaction": txn["id"],
        "new_entry": account["name"],
        "confidence": choice.confidence,
        "amount_difference_paisa": 0,
        "date_difference_days": 0,
    }
