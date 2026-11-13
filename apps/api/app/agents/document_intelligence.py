"""Agent 1: Document Intelligence.

Reads an invoice, bill, receipt or bank statement; stores what it read with a confidence
for each field; flags missing fields and duplicates; and hands the document on to the
Bookkeeping or Bank Reconciliation agent, or to a person when it is not sure.
"""

from collections import Counter
from statistics import mean
from typing import Any

from app.agents.base import Context, dedupe_key, read_content
from app.agents.money import format_rupees, parse_date, to_paisa
from app.agents.validation import Findings, check_date, check_totals

REQUIRED = {
    "invoice": ("vendor_name", "invoice_number", "invoice_date", "total"),
    "bill": ("vendor_name", "invoice_number", "invoice_date", "total"),
    "receipt": ("vendor_name", "invoice_date", "total"),
    "other": ("total",),
}
REVIEW_BELOW = 0.75


def run(ctx: Context) -> dict[str, Any]:
    document_id = ctx.task.get("document_id")
    if not document_id:
        raise ValueError("Document Intelligence needs a document.")
    document = ctx.store.select("documents", id=f"eq.{document_id}", select="*")[0]
    ctx.store.update("documents", {"status": "processing"}, id=f"eq.{document_id}")
    content = read_content(ctx.store, document)
    ctx.log(
        "Read the file",
        mime_type=document["mime_type"],
        text_layer=content.text is not None,
        provider=ctx.provider.name,
    )

    looks_like_statement = document["doc_type"] == "bank_statement" or (
        content.text is not None and "statement" in content.text[:600].lower() and "balance" in content.text.lower()
    )
    if looks_like_statement:
        return _statement(ctx, document, content)
    return _invoice_like(ctx, document, content)


def _invoice_like(ctx: Context, document: dict, content) -> dict[str, Any]:
    ext = ctx.provider.extract_document(content, ctx.client["name"])
    findings = Findings()
    for warning in ext.warnings:
        findings.warn(warning)

    subtotal, tax, total = to_paisa(ext.subtotal), to_paisa(ext.tax), to_paisa(ext.total)
    if subtotal is None and total is not None and tax is not None:
        subtotal = total - tax
    if subtotal is None and total is not None and tax is None:
        subtotal, tax = total, 0
    issued, due = parse_date(ext.invoice_date), parse_date(ext.due_date)
    check_totals(subtotal, tax, total, findings)
    check_date(issued, "document date", findings, ctx.today)

    doc_type = ext.doc_type if ext.doc_type in REQUIRED else "other"
    values = {
        "vendor_name": ext.vendor_name,
        "invoice_number": ext.invoice_number,
        "invoice_date": issued,
        "total": total,
    }
    missing = [f for f in REQUIRED[doc_type] if values.get(f) in (None, "")]
    for field in missing:
        findings.warn(f"Missing {field.replace('_', ' ')}.")

    key_fields = [f for f in REQUIRED[doc_type]]
    confidences = [0.0 if f in missing else float(ext.field_confidence.get(f, 0.6)) for f in key_fields]
    overall = round(mean(confidences), 3) if confidences else 0.0

    duplicate_of = _find_duplicate(ctx, document["id"], ext.vendor_name, ext.invoice_number, total, issued)
    if duplicate_of:
        findings.warn("This looks like a document that was already processed.")

    ctx.store.insert(
        "document_extractions",
        {
            "document_id": document["id"],
            "client_id": ctx.client_id,
            "task_id": ctx.task["id"],
            "doc_type": doc_type,
            "vendor_name": ext.vendor_name,
            "vendor_ntn": ext.vendor_ntn,
            "customer_name": ext.customer_name,
            "invoice_number": ext.invoice_number,
            "invoice_date": issued.isoformat() if issued else None,
            "due_date": due.isoformat() if due else None,
            "currency": ext.currency or "PKR",
            "subtotal_paisa": subtotal,
            "tax_paisa": tax,
            "total_paisa": total,
            "line_items": [item.model_dump() for item in ext.line_items],
            "field_confidence": ext.field_confidence,
            "overall_confidence": overall,
            "warnings": findings.warnings,
            "missing_fields": missing,
            "duplicate_of": duplicate_of,
            "provider": ctx.provider.name,
            "created_by": ctx.task.get("created_by"),
        },
        upsert_on="document_id",
        merge=True,
    )

    needs_person = bool(duplicate_of) or overall < REVIEW_BELOW or total is None or doc_type == "other"
    ctx.store.update(
        "documents",
        {"doc_type": doc_type, "status": "needs_review" if needs_person else "extracted"},
        id=f"eq.{document['id']}",
    )
    label = f"{(ext.vendor_name or 'Unknown sender')[:60]}, {format_rupees(total) if total else 'no total'}"
    if needs_person:
        reason = (
            "possible duplicate"
            if duplicate_of
            else "could not be read"
            if total is None
            else f"low confidence ({overall:.0%})"
        )
        ctx.approval(
            "document_review",
            document["id"],
            f"Check document: {label} ({reason})",
            "high" if duplicate_of else "medium",
        )
        ctx.log("Sent to a person for review", "warning", reason=reason, warnings=findings.warnings)
    else:
        ctx.queue("bookkeeping", document_id=document["id"])
        ctx.log("Read with confidence; passed to Bookkeeping", confidence=overall)

    return {
        "doc_type": doc_type,
        "total_paisa": total,
        "confidence": overall,
        "missing_fields": missing,
        "warnings": findings.warnings,
        "duplicate_of": duplicate_of,
        "next": "review" if needs_person else "bookkeeping",
    }


def _find_duplicate(
    ctx: Context, document_id: str, vendor: str | None, number: str | None, total: int | None, issued
) -> str | None:
    if vendor and number:
        rows = ctx.store.select(
            "document_extractions",
            client_id=f"eq.{ctx.client_id}",
            vendor_name=f"ilike.{vendor}",
            invoice_number=f"ilike.{number}",
            document_id=f"neq.{document_id}",
            select="document_id",
            limit="1",
        )
        if rows:
            return rows[0]["document_id"]
    if vendor and total and issued:
        rows = ctx.store.select(
            "document_extractions",
            client_id=f"eq.{ctx.client_id}",
            vendor_name=f"ilike.{vendor}",
            total_paisa=f"eq.{total}",
            invoice_date=f"eq.{issued.isoformat()}",
            document_id=f"neq.{document_id}",
            select="document_id",
            limit="1",
        )
        if rows:
            return rows[0]["document_id"]
    return None


def _statement(ctx: Context, document: dict, content) -> dict[str, Any]:
    statement = ctx.provider.extract_statement(content)
    findings = Findings()
    for warning in statement.warnings:
        findings.warn(warning)

    rows: list[dict] = []
    seen: Counter = Counter()
    for line in statement.lines:
        day, amount = parse_date(line.date), to_paisa(line.amount)
        if day is None or not amount:
            findings.warn(f"Skipped an unreadable line: {line.description[:50]}")
            continue
        signature = (day, amount, line.description.strip().lower())
        seen[signature] += 1
        if seen[signature] == 2:
            findings.warn(f"Possible duplicate on {day:%d/%m/%Y}: {line.description[:40]} {format_rupees(amount)}")
        rows.append(
            {
                "client_id": ctx.client_id,
                "document_id": document["id"],
                "bank_account": statement.account or statement.bank_name or "Main account",
                "txn_date": day.isoformat(),
                "description": line.description[:300],
                "reference": line.reference,
                "amount_paisa": amount,
                "balance_paisa": to_paisa(line.balance) if line.balance else None,
                # The occurrence number keeps two genuine identical lines apart, while the same
                # statement uploaded twice adds nothing new.
                "dedupe_key": dedupe_key(
                    day, amount, line.description.strip().lower(), line.reference, seen[signature]
                ),
                "created_by": ctx.task.get("created_by"),
            }
        )

    opening, closing = to_paisa(statement.opening_balance), to_paisa(statement.closing_balance)
    if opening is not None and closing is not None and rows:
        movement = sum(r["amount_paisa"] for r in rows)
        if opening + movement != closing:
            findings.warn(
                f"Opening {format_rupees(opening)} plus the lines ({format_rupees(movement)}) does not equal "
                f"closing {format_rupees(closing)}. Some lines may be missing."
            )

    inserted = ctx.store.insert("bank_transactions", rows, upsert_on="client_id,dedupe_key") if rows else []
    ctx.store.insert(
        "document_extractions",
        {
            "document_id": document["id"],
            "client_id": ctx.client_id,
            "task_id": ctx.task["id"],
            "doc_type": "bank_statement",
            "vendor_name": statement.bank_name,
            "total_paisa": None,
            "overall_confidence": 0.9 if rows and len(findings.warnings) == 0 else 0.6,
            "warnings": findings.warnings,
            "line_items": [],
            "provider": ctx.provider.name,
            "created_by": ctx.task.get("created_by"),
        },
        upsert_on="document_id",
        merge=True,
    )
    ctx.store.update(
        "documents",
        {"doc_type": "bank_statement", "status": "extracted" if rows else "needs_review"},
        id=f"eq.{document['id']}",
    )
    ctx.log("Imported bank statement lines", lines=len(rows), new=len(inserted), warnings=findings.warnings)
    if rows:
        ctx.queue("bank_reconciliation", statement_document_id=document["id"])
    else:
        ctx.approval("document_review", document["id"], "Bank statement could not be read", "medium")
    return {
        "doc_type": "bank_statement",
        "lines": len(rows),
        "new_lines": len(inserted),
        "warnings": findings.warnings,
        "next": "bank_reconciliation" if rows else "review",
    }
