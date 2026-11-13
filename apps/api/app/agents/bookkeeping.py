"""Agent 2: Bookkeeping.

Turns a document that has been read into a balanced draft journal entry, with the account
choice, the reasoning, the source document and a confidence. It records the bill or invoice
in payables or receivables. Every draft waits in the Approval Center: nothing is posted here.
"""

from datetime import date, timedelta
from statistics import median
from typing import Any

from app.agents.base import Context
from app.agents.money import format_rupees
from app.agents.validation import check_balanced

CODES = {
    "cash": "1100",
    "receivables": "1200",
    "input_tax": "1410",
    "payables": "2100",
    "output_tax": "2200",
    "sales": "4100",
}


def run(ctx: Context) -> dict[str, Any]:
    document_id = ctx.task.get("document_id") or ctx.task["input"].get("document_id")
    extraction = ctx.store.select("document_extractions", document_id=f"eq.{document_id}", select="*")
    if not extraction:
        raise ValueError("This document has not been read yet.")
    ext = extraction[0]
    if ext["total_paisa"] is None:
        raise ValueError("The document has no total; a person must enter it first.")

    existing = ctx.store.select(
        "journal_entries", source_document_id=f"eq.{document_id}", status="in.(draft,posted)", select="id"
    )
    if existing:
        ctx.log("A journal entry already exists for this document; nothing new was drafted.")
        return {"entry_id": existing[0]["id"], "skipped": True}

    chart = ctx.accounts()
    by_code = {a["code"]: a for a in chart}
    missing = [c for c in CODES.values() if c not in by_code]
    if missing:
        raise ValueError(f"The chart of accounts is missing codes {', '.join(missing)}.")

    facts = {
        "doc_type": ext["doc_type"],
        "issued_by_client": ext["doc_type"] == "invoice",
        "vendor_name": ext["vendor_name"],
        "customer_name": ext["customer_name"],
        "invoice_number": ext["invoice_number"],
        "total": format_rupees(ext["total_paisa"]),
        "line_items": ext["line_items"],
    }
    choice = ctx.provider.choose_account(
        facts, [{"code": a["code"], "name": a["name"], "type": a["type"]} for a in chart]
    )
    flags: list[str] = []
    if choice.account_code not in by_code:
        flags.append(f"The suggested account {choice.account_code} is not in the chart; using Miscellaneous.")
        choice.account_code, choice.confidence = "5900", min(choice.confidence, 0.3)
    main = by_code[choice.account_code]

    total = int(ext["total_paisa"])
    tax = int(ext["tax_paisa"] or 0)
    net = int(ext["subtotal_paisa"] if ext["subtotal_paisa"] is not None else total - tax)
    if net + tax != total:
        flags.append("Subtotal and tax do not add up to the total; tax was set to the difference.")
        tax = total - net
    entry_date = date.fromisoformat(ext["invoice_date"]) if ext["invoice_date"] else ctx.today
    party = ext["customer_name"] if ext["doc_type"] == "invoice" else ext["vendor_name"]
    number = ext["invoice_number"] or "no number"

    def line(code: str, debit: int = 0, credit: int = 0, text: str = "") -> dict:
        return {"account_id": by_code[code]["id"], "debit_paisa": debit, "credit_paisa": credit, "description": text}

    if ext["doc_type"] == "invoice":
        memo = f"Sales invoice {number} to {party or 'customer'}"
        lines = [line(CODES["receivables"], debit=total, text=party or "")]
        lines.append(line(choice.account_code if main["type"] == "income" else CODES["sales"], credit=net, text=memo))
        if tax:
            lines.append(line(CODES["output_tax"], credit=tax, text="Output sales tax"))
    elif ext["doc_type"] == "bill":
        memo = f"Bill {number} from {party or 'supplier'}"
        lines = [line(choice.account_code, debit=net, text=memo)]
        if tax:
            lines.append(line(CODES["input_tax"], debit=tax, text="Input sales tax"))
        lines.append(line(CODES["payables"], credit=total, text=party or ""))
    else:  # receipt: paid on the spot
        memo = f"Cash receipt from {party or 'supplier'}"
        lines = [
            line(choice.account_code, debit=total, text=memo),
            line(CODES["cash"], credit=total, text="Paid in cash"),
        ]
    lines = [entry for entry in lines if entry["debit_paisa"] or entry["credit_paisa"]]
    check_balanced(lines)

    flags += _unusual(ctx, choice.account_code, by_code, total, party, entry_date)
    duplicate = _possible_duplicate(ctx, total, entry_date, party)
    if duplicate:
        flags.append("A similar entry (same amount, date and party) already exists.")

    material = ctx.materiality > 0 and total >= ctx.materiality
    if material or duplicate or choice.confidence < 0.6:
        risk = "high"
    elif choice.confidence < 0.85 or flags:
        risk = "medium"
    else:
        risk = "low"

    entry = ctx.store.insert(
        "journal_entries",
        {
            "client_id": ctx.client_id,
            "entry_date": entry_date.isoformat(),
            "memo": memo[:200],
            "source_document_id": document_id,
            "task_id": ctx.task["id"],
            "reasoning": choice.reasoning,
            "confidence": round(choice.confidence, 3),
            "flags": flags,
            "total_paisa": total,
            "created_by": ctx.task.get("created_by"),
            **ctx.stamp,
        },
    )[0]
    ctx.store.insert(
        "journal_lines",
        [
            {
                **entry_line,
                "entry_id": entry["id"],
                "client_id": ctx.client_id,
                "line_no": n,
                "created_by": ctx.task.get("created_by"),
            }
            for n, entry_line in enumerate(lines, start=1)
        ],
    )

    if ext["doc_type"] in ("invoice", "bill") and ext["invoice_number"] and party:
        due = date.fromisoformat(ext["due_date"]) if ext["due_date"] else entry_date + timedelta(days=30)
        ctx.store.insert(
            "invoices",
            {
                "client_id": ctx.client_id,
                "kind": "receivable" if ext["doc_type"] == "invoice" else "payable",
                "counterparty": party,
                "number": ext["invoice_number"],
                "issue_date": entry_date.isoformat(),
                "due_date": max(due, entry_date).isoformat(),
                "total_paisa": total,
                "document_id": document_id,
                "journal_entry_id": entry["id"],
                "created_by": ctx.task.get("created_by"),
            },
            upsert_on="client_id,kind,counterparty,number",
        )

    accounts = ", ".join(by_code_name(by_code, lines))
    summary = f"{memo}, {format_rupees(total)} ({accounts})"
    if material:
        summary += " - above the review amount"
    ctx.approval("journal_draft", entry["id"], summary, risk)
    ctx.log("Drafted a journal entry for review", entry_id=entry["id"], risk=risk, flags=flags)
    return {
        "entry_id": entry["id"],
        "total_paisa": total,
        "account": choice.account_code,
        "confidence": choice.confidence,
        "risk": risk,
        "flags": flags,
    }


def by_code_name(by_code: dict, lines: list[dict]) -> list[str]:
    names = {a["id"]: a["name"] for a in by_code.values()}
    side = [
        "Dr " + names[entry["account_id"]] if entry["debit_paisa"] else "Cr " + names[entry["account_id"]]
        for entry in lines
    ]
    return side[:3]


def _unusual(ctx: Context, code: str, by_code: dict, total: int, party: str | None, when: date) -> list[str]:
    """An amount far above what this account usually sees is worth a second look."""
    rows = ctx.store.select(
        "journal_lines",
        client_id=f"eq.{ctx.client_id}",
        account_id=f"eq.{by_code[code]['id']}",
        select="debit_paisa,credit_paisa,journal_entries!inner(status,entry_date)",
        **{"journal_entries.status": "eq.posted"},
        limit="200",
    )
    amounts = [r["debit_paisa"] or r["credit_paisa"] for r in rows]
    if len(amounts) >= 4:
        usual = median(amounts)
        if usual and total > 3 * usual:
            return [
                f"About {total / usual:.0f} times the usual amount for {by_code[code]['name']} ({format_rupees(int(usual))})."
            ]
    if when.weekday() == 6 and total >= 100_000_00:
        return ["A large amount dated on a Sunday."]
    return []


def _possible_duplicate(ctx: Context, total: int, when: date, party: str | None) -> bool:
    rows = ctx.store.select(
        "journal_entries",
        client_id=f"eq.{ctx.client_id}",
        total_paisa=f"eq.{total}",
        entry_date=f"eq.{when.isoformat()}",
        status="in.(draft,posted)",
        select="memo",
    )
    return any(party and party.lower() in (r["memo"] or "").lower() for r in rows)
