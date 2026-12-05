"""Agent 8: Audit Evidence.

Links every posted entry of a period to its source document and approval, lists what has no
evidence, and finds records that disagree with each other. The package supports the
auditor; it does not decide whether the evidence is sufficient.
"""

from datetime import timedelta
from typing import Any

from app.agents.anomalies import find_anomalies
from app.agents.base import Context
from app.agents.financial_reporting import period_from
from app.agents.money import format_rupees

DISCLAIMER = (
    "Prepared to support the auditor. It does not state that the evidence is sufficient for a "
    "statutory audit: the qualified auditor decides the procedures and the sufficiency of evidence."
)
HISTORY_DAYS = 365
CHUNK = 100


def _vendors(ctx: Context, doc_ids: list[str]) -> dict[str, str]:
    """Vendor named on each document, read in chunks so the request stays short."""
    found: dict[str, str] = {}
    for i in range(0, len(doc_ids), CHUNK):
        for x in ctx.store.select(
            "document_extractions",
            document_id=f"in.({','.join(doc_ids[i : i + CHUNK])})",
            vendor_name="not.is.null",
            select="document_id,vendor_name",
        ):
            found[x["document_id"]] = x["vendor_name"]
    return found


def run(ctx: Context) -> dict[str, Any]:
    start, end = period_from(ctx)
    entries = ctx.store.select(
        "journal_entries",
        client_id=f"eq.{ctx.client_id}",
        status="in.(posted,reversed)",
        entry_date=f"gte.{start.isoformat()}",
        select="id,entry_date,memo,total_paisa,status,posted_by,posted_at,source_document_id,reversal_of,"
        "documents:source_document_id(id,original_filename,sha256)",
        order="entry_date",
        **{"and": f"(entry_date.lte.{end.isoformat()})"},
    )
    approvals = {
        a["subject_id"]: a
        for a in ctx.store.select(
            "approvals",
            client_id=f"eq.{ctx.client_id}",
            subject_type="eq.journal_draft",
            status="eq.approved",
            select="subject_id,decided_by,decided_at",
        )
    }

    doc_ids = [e["source_document_id"] for e in entries if e["source_document_id"]]
    extracted_totals = {
        x["document_id"]: x["total_paisa"]
        for x in (
            ctx.store.select(
                "document_extractions", document_id=f"in.({','.join(doc_ids)})", select="document_id,total_paisa"
            )
            if doc_ids
            else []
        )
    }

    index, missing, inconsistent = [], [], []
    for e in entries:
        doc = e.get("documents")
        approval = approvals.get(e["id"])
        index.append(
            {
                "entry_id": e["id"],
                "date": e["entry_date"],
                "memo": e["memo"],
                "amount_paisa": e["total_paisa"],
                "status": e["status"],
                "document": doc["original_filename"] if doc else None,
                "document_sha256": doc["sha256"] if doc else None,
                "approved_at": approval["decided_at"] if approval else e["posted_at"],
            }
        )
        if not doc and not e["reversal_of"]:
            missing.append(
                {
                    "entry_id": e["id"],
                    "memo": e["memo"],
                    "amount_paisa": e["total_paisa"],
                    "issue": "No source document",
                }
            )
        if not approval and not e["reversal_of"]:
            inconsistent.append({"entry_id": e["id"], "memo": e["memo"], "issue": "Posted without a recorded approval"})
        extracted = extracted_totals.get(e["source_document_id"])
        if extracted is not None and extracted != e["total_paisa"]:
            inconsistent.append(
                {
                    "entry_id": e["id"],
                    "memo": e["memo"],
                    "issue": f"Entry total {format_rupees(e['total_paisa'])} differs from the document "
                    f"total {format_rupees(extracted)}",
                }
            )

    for m in ctx.store.select(
        "bank_matches",
        client_id=f"eq.{ctx.client_id}",
        status="eq.confirmed",
        amount_difference_paisa="neq.0",
        select="id,amount_difference_paisa,reasoning",
    ):
        inconsistent.append(
            {
                "match_id": m["id"],
                "issue": f"Bank match confirmed with a difference of "
                f"{format_rupees(abs(m['amount_difference_paisa']))}",
            }
        )
    for d in ctx.store.select(
        "document_extractions",
        client_id=f"eq.{ctx.client_id}",
        duplicate_of="not.is.null",
        select="document_id,vendor_name,invoice_number",
    ):
        inconsistent.append(
            {
                "document_id": d["document_id"],
                "issue": f"Possible duplicate document: {d['vendor_name']} {d['invoice_number'] or ''}".strip(),
            }
        )

    # A year of earlier posted entries gives each vendor's usual amount and the regular payments.
    earlier = ctx.store.select(
        "journal_entries",
        client_id=f"eq.{ctx.client_id}",
        status="eq.posted",
        entry_date=f"gte.{(start - timedelta(days=HISTORY_DAYS)).isoformat()}",
        select="id,entry_date,memo,total_paisa,status,source_document_id,reversal_of",
        order="entry_date.desc",
        limit="1000",
        **{"and": f"(entry_date.lt.{start.isoformat()})"},
    )
    all_docs = sorted({e["source_document_id"] for e in [*entries, *earlier] if e["source_document_id"]})
    anomalies = find_anomalies(entries, earlier, _vendors(ctx, all_docs))

    activity = ctx.store.select(
        "audit_log",
        client_id=f"eq.{ctx.client_id}",
        occurred_at=f"gte.{start.isoformat()}",
        select="occurred_at,actor_kind,action,entity_type,entity_id",
        order="occurred_at",
        limit="500",
    )
    covered = sum(1 for i in index if i["document"])
    body = {
        "entries": index,
        "missing_evidence": missing,
        "inconsistencies": inconsistent,
        "anomalies": anomalies,
        "activity_log": activity,
        "coverage": round(covered / len(index), 3) if index else 1.0,
        "disclaimer": DISCLAIMER,
    }
    ctx.output(
        "audit_evidence", "audit_package", f"Audit support package {start:%d/%m/%Y} to {end:%d/%m/%Y}", body, start, end
    )
    ctx.log(
        "Audit support package ready",
        entries=len(index),
        missing=len(missing),
        inconsistent=len(inconsistent),
        anomalies=len(anomalies),
    )
    return {
        "entries": len(index),
        "with_documents": covered,
        "missing_evidence": len(missing),
        "inconsistencies": len(inconsistent),
        "anomalies": len(anomalies),
        "coverage": body["coverage"],
    }
