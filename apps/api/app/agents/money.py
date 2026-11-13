"""Parsing amounts and dates the way they appear on Pakistani documents.

Money leaves this module as integer paisa. Nothing here uses floats.
"""

import re
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

_AMOUNT = re.compile(r"-?\(?\s*(?:rs\.?|pkr)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*\)?(?:\s*(cr|dr))?", re.I)

MONTHS = {
    m: i
    for i, names in enumerate(
        [
            ("jan", "january"),
            ("feb", "february"),
            ("mar", "march"),
            ("apr", "april"),
            ("may",),
            ("jun", "june"),
            ("jul", "july"),
            ("aug", "august"),
            ("sep", "sept", "september"),
            ("oct", "october"),
            ("nov", "november"),
            ("dec", "december"),
        ],
        start=1,
    )
    for m in names
}


def to_paisa(text: str | int | Decimal | None) -> int | None:
    """'Rs. 1,250.50' -> 125050. Brackets or a minus sign make it negative. None if unreadable."""
    if text is None:
        return None
    if isinstance(text, int):
        return text * 100
    if isinstance(text, Decimal):
        return int((text * 100).to_integral_value())
    raw = text.strip()
    match = _AMOUNT.search(raw)
    if not match:
        return None
    try:
        value = Decimal(match.group(1).replace(",", ""))
    except InvalidOperation:
        return None
    negative = raw.startswith("-") or raw.startswith("(") or (match.group(2) or "").lower() == "dr"
    paisa = int((value * 100).to_integral_value())
    return -paisa if negative else paisa


def parse_date(text: str | None) -> date | None:
    """Day-first dates: 05/10/2026, 5-10-26, 05-Oct-2026, 5 October 2026, 2026-10-05."""
    if not text:
        return None
    s = text.strip().rstrip(".,")
    try:
        return datetime.strptime(s, "%Y-%m-%d").date()
    except ValueError:
        pass
    m = re.fullmatch(r"(\d{1,2})[/\-. ](\d{1,2})[/\-. ](\d{2,4})", s)
    if m:
        day, month, year = int(m.group(1)), int(m.group(2)), int(m.group(3))
        return _safe_date(year, month, day)
    m = re.fullmatch(r"(\d{1,2})[\-/ ]([A-Za-z]{3,9})[\-/ ,]+(\d{2,4})", s)
    if m and m.group(2).lower() in MONTHS:
        return _safe_date(int(m.group(3)), MONTHS[m.group(2).lower()], int(m.group(1)))
    m = re.fullmatch(r"([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})", s)
    if m and m.group(1).lower() in MONTHS:
        return _safe_date(int(m.group(3)), MONTHS[m.group(1).lower()], int(m.group(2)))
    return None


def _safe_date(year: int, month: int, day: int) -> date | None:
    if year < 100:
        year += 2000
    try:
        return date(year, month, day)
    except ValueError:
        return None


def format_rupees(paisa: int) -> str:
    """125050 -> 'Rs 1,250.50'; 125000 -> 'Rs 1,250'."""
    sign = "-" if paisa < 0 else ""
    whole, rest = divmod(abs(paisa), 100)
    text = f"{whole:,}" if rest == 0 else f"{whole:,}.{rest:02d}"
    return f"{sign}Rs {text}"
