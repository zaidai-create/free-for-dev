"""Rule-based checks for unusual entries, for the Audit Evidence package.

No AI and no guessing: each rule is a plain test anyone can repeat, and each finding says which
rule raised it. A finding is a prompt to look, not a conclusion that something is wrong.

Rules, for posted entries in the period (reversals and reversed entries are left out):
- round_sum: Rs 100,000 or more, in whole Rs 10,000s, which invoices seldom are. A sum that
  repeats an earlier entry with the same memo (a monthly salary or rent) is left out.
- sunday: dated on a Sunday, the weekly holiday in Pakistan.
- new_vendor: the first entry ever for a vendor (from its document).
- unusual_amount: more than three times the vendor's usual (median) amount, with at least
  three earlier entries to compare with.
- repeat_payment: the same amount to the same vendor within 7 days, from different documents.
"""

import re
from datetime import date
from statistics import median
from typing import Any

from app.agents.money import format_rupees

ROUND_FROM_PAISA = 100_000 * 100
ROUND_STEP_PAISA = 10_000 * 100
UNUSUAL_TIMES = 3
UNUSUAL_MIN_HISTORY = 3
REPEAT_DAYS = 7


def _vendor_key(name: str | None) -> str | None:
    if not name:
        return None
    # "Gul Ahmed (Pvt.) Ltd" and "GUL AHMED (PVT) LTD" are the same vendor.
    key = " ".join(re.sub(r"[^\w]+", " ", name.lower()).split())
    return key or None


def _memo_key(entry: dict[str, Any]) -> str:
    return " ".join(str(entry.get("memo") or "").lower().split())


def _counts(entry: dict[str, Any]) -> bool:
    return entry.get("status") == "posted" and not entry.get("reversal_of")


def find_anomalies(
    period_entries: list[dict[str, Any]],
    earlier_entries: list[dict[str, Any]],
    vendor_of: dict[str, str],
) -> list[dict[str, Any]]:
    """Findings for the period's entries, in date order; earlier entries give each vendor's history.

    Entries need id, entry_date (YYYY-MM-DD), memo, total_paisa, status, reversal_of and
    source_document_id. vendor_of maps a document id to the vendor named on it.
    """
    history: dict[str, list[tuple[date, int]]] = {}
    repeats: set[tuple[str, int]] = set()
    for e in sorted(earlier_entries, key=lambda e: e["entry_date"]):
        if not _counts(e):
            continue
        repeats.add((_memo_key(e), int(e["total_paisa"])))
        vendor = _vendor_key(vendor_of.get(e.get("source_document_id") or ""))
        if vendor:
            history.setdefault(vendor, []).append((date.fromisoformat(e["entry_date"]), int(e["total_paisa"])))

    findings: list[dict[str, Any]] = []
    recent: dict[str, list[tuple[date, int, str | None]]] = {}

    def add(e: dict[str, Any], rule: str, issue: str) -> None:
        findings.append(
            {
                "entry_id": e["id"],
                "date": e["entry_date"],
                "memo": e["memo"],
                "amount_paisa": int(e["total_paisa"]),
                "rule": rule,
                "issue": issue,
            }
        )

    for e in sorted(period_entries, key=lambda e: (e["entry_date"], e["id"])):
        if not _counts(e):
            continue
        amount = int(e["total_paisa"])
        day = date.fromisoformat(e["entry_date"])
        doc = e.get("source_document_id")
        name = vendor_of.get(doc or "")
        vendor = _vendor_key(name)

        recurring = (_memo_key(e), amount) in repeats
        repeats.add((_memo_key(e), amount))
        if amount >= ROUND_FROM_PAISA and amount % ROUND_STEP_PAISA == 0 and not recurring:
            add(
                e,
                "round_sum",
                f"Round sum of {format_rupees(amount)}: check it is supported by an invoice or agreement",
            )
        if day.weekday() == 6:
            add(e, "sunday", "Dated on a Sunday: check the date")

        if vendor:
            past = history.get(vendor, [])
            if not past:
                add(e, "new_vendor", f"First entry for {name}: check the vendor is genuine")
            elif len(past) >= UNUSUAL_MIN_HISTORY:
                usual = median(a for _, a in past)
                if usual > 0 and amount > UNUSUAL_TIMES * usual:
                    add(
                        e,
                        "unusual_amount",
                        f"{format_rupees(amount)} is more than {UNUSUAL_TIMES} times the usual "
                        f"{format_rupees(int(usual))} for {name}",
                    )
            for seen_day, seen_amount, seen_doc in recent.get(vendor, []):
                if seen_amount == amount and (day - seen_day).days <= REPEAT_DAYS and seen_doc != doc:
                    add(
                        e, "repeat_payment", f"Same amount to {name} on {seen_day:%d/%m/%Y}: check it is not paid twice"
                    )
                    break
            recent.setdefault(vendor, []).append((day, amount, doc))
            history.setdefault(vendor, []).append((day, amount))

    return findings
