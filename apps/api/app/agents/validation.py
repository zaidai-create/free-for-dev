"""The validation engine: checks agent output before anything is stored.

A failed check never silently "fixes" a figure. It either blocks the write (the task fails
and is retried or sent to a person) or it is recorded as a warning that raises the risk
level of the approval a reviewer sees.
"""

import re
from dataclasses import dataclass, field
from datetime import date, timedelta


class ValidationError(Exception):
    pass


@dataclass
class Findings:
    warnings: list[str] = field(default_factory=list)

    def warn(self, message: str) -> None:
        if message not in self.warnings:
            self.warnings.append(message)


def check_totals(subtotal: int | None, tax: int | None, total: int | None, findings: Findings) -> None:
    """subtotal + tax should equal total, to within one rupee of rounding."""
    if total is None:
        return
    if total <= 0:
        findings.warn("The total is zero or negative.")
    if subtotal is not None and tax is not None and abs(subtotal + tax - total) > 100:
        findings.warn(
            f"Subtotal plus tax ({(subtotal + tax) / 100:,.2f}) does not equal the total ({total / 100:,.2f})."
        )
    if subtotal is not None and tax is None and subtotal > total:
        findings.warn("The subtotal is larger than the total.")


def check_date(value: date | None, label: str, findings: Findings, today: date | None = None) -> None:
    today = today or date.today()
    if value is None:
        return
    if value > today + timedelta(days=1):
        findings.warn(f"The {label} ({value:%d/%m/%Y}) is in the future.")
    if value < today - timedelta(days=3 * 365):
        findings.warn(f"The {label} ({value:%d/%m/%Y}) is more than three years old.")


def check_balanced(lines: list[dict]) -> int:
    """Every journal draft must balance before it is stored. Returns the total."""
    debit = sum(int(line.get("debit_paisa", 0)) for line in lines)
    credit = sum(int(line.get("credit_paisa", 0)) for line in lines)
    if len(lines) < 2:
        raise ValidationError("A journal entry needs at least two lines.")
    for line in lines:
        d, c = int(line.get("debit_paisa", 0)), int(line.get("credit_paisa", 0))
        if d < 0 or c < 0 or (d == 0) == (c == 0):
            raise ValidationError("Each line must be either a positive debit or a positive credit.")
    if debit != credit:
        raise ValidationError(f"Debits ({debit}) and credits ({credit}) do not balance.")
    return debit


_NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?")


def numbers_in(text: str) -> set[str]:
    return {n.replace(",", "").rstrip(".").removesuffix(".00") for n in _NUMBER.findall(text)}


def check_grounded(answer: str, facts_text: str) -> list[str]:
    """Numbers in an AI-written answer that do not appear in the facts it was given.

    The CFO and reporting agents refuse an answer that introduces a figure of its own.
    """
    allowed = numbers_in(facts_text)
    return sorted(n for n in numbers_in(answer) if n not in allowed and len(n.replace(".", "")) > 2)
