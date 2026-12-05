#!/usr/bin/env python3
"""Checks a Financey IRIS fill plan and prints what to enter in IRIS.

Refuses a plan that is not approved and confirmed, or whose amounts do not add up.
Standard library only. Usage: python check_plan.py iris-plan-2026-name.json
"""

import json
import sys

SECTIONS = {
    "149": "Salary (employer)",
    "151": "Bank profit",
    "150": "Dividends",
    "155": "Rent",
    "153": "Payments for goods, services or contracts",
    "154A": "Export of services",
    "148": "Imports",
    "147": "Advance tax paid",
    "37A": "Capital gain on shares (NCCPL)",
    "231B": "Motor vehicle registration or transfer",
    "235": "Electricity bill",
    "236": "Mobile phone and internet",
    "236C": "Sale or transfer of property",
    "236K": "Purchase of property",
}


def rs(n: int) -> str:
    return f"Rs {n:,}"


def problems(plan: dict) -> list[str]:
    found = []
    if plan.get("format") != "financey-iris-fill-plan/1":
        found.append("This is not a Financey IRIS fill plan (format financey-iris-fill-plan/1).")
    if not plan.get("approved_at") or not plan.get("taxpayer_confirmed_at"):
        found.append("The return is not approved and confirmed by the taxpayer, so it is not ready to file.")
    year = plan.get("tax_year")
    if not isinstance(year, int) or not 2020 <= year <= 2100:
        found.append("The tax year is missing or wrong.")
    for item in plan.get("income", []):
        if not isinstance(item.get("rupees"), int) or item["rupees"] < 0:
            found.append(f"Income {item.get('key')}: the amount is not a whole number of rupees.")
    for line in plan.get("tax_deducted", []):
        if line.get("section") not in SECTIONS:
            found.append(f"Unknown withholding section {line.get('section')!r}.")
        if not isinstance(line.get("rupees"), int) or line["rupees"] < 0:
            found.append(f"Section {line.get('section')}: the amount is not a whole number of rupees.")
    expected = plan.get("expected", {})
    deducted = sum(line.get("rupees", 0) for line in plan.get("tax_deducted", []))
    if expected.get("already_deducted") != deducted:
        found.append(f"Tax deducted lines add up to {rs(deducted)}, but the plan expects {rs(expected.get('already_deducted', 0))}.")
    if expected.get("total_tax", 0) - expected.get("already_deducted", 0) != expected.get("balance"):
        found.append("Total tax minus tax deducted does not equal the balance.")
    taxpayer = plan.get("taxpayer", {})
    cnic = taxpayer.get("cnic_masked") or ""
    if any(ch.isdigit() for ch in cnic[6:13]):
        found.append("The plan holds more of the CNIC than the masked form. Do not use it.")
    if taxpayer.get("kind", "individual") == "individual" and not cnic:
        found.append("An individual's plan must carry the masked CNIC.")
    if taxpayer.get("kind") in ("aop", "company") and not taxpayer.get("ntn"):
        found.append("A firm's or company's plan must carry its NTN.")
    return found


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__.strip())
        return 2
    with open(sys.argv[1], encoding="utf-8") as f:
        plan = json.load(f)
    issues = problems(plan)
    if issues:
        print("NOT READY TO FILL:")
        for issue in issues:
            print(f"  - {issue}")
        return 1

    t = plan["taxpayer"]
    who = t.get("cnic_masked") or f"NTN {t.get('ntn')}"
    print(f"Taxpayer: {t['name']} ({who}) · tax year {plan['tax_year']} ({plan['period']})")
    print(f"Form: {plan['form']}")
    print(f"Approved {plan['approved_at']} · taxpayer confirmed {plan['taxpayer_confirmed_at']}\n")
    print("Enter in IRIS:")
    for item in plan["income"]:
        print(f"  {item['key']:<26} {rs(item['rupees']):>16}   look for: {' / '.join(item['iris_labels'])}")
    for line in plan["tax_deducted"]:
        note = "" if line.get("checked_in_iris") else "   (not checked against IRIS's record)"
        print(f"  tax {line['section']:<22} {rs(line['rupees']):>16}   {SECTIONS[line['section']]}{note}")
    for line in plan.get("tax_chargeable", []):
        print(f"  taxed apart: {line['label']} at {line['rate']}: {rs(line['rupees'])}")
    w = plan.get("wealth") or {}
    if any(v is not None for v in w.values()):
        print("\nWealth statement (116(2)):")
        for key, label in (("net_assets_1_july", "Net assets on 1 July"), ("net_assets_30_june", "Net assets on 30 June"), ("personal_expenses", "Personal expenses")):
            if w.get(key) is not None:
                print(f"  {label:<24} {rs(w[key]):>16}")
    e = plan["expected"]
    print("\nIRIS should then show (within Rs %d):" % e["tolerance_rupees"])
    print(f"  Total tax            {rs(e['total_tax']):>16}")
    print(f"  Already deducted     {rs(e['already_deducted']):>16}")
    print(f"  Balance              {rs(abs(e['balance'])):>16}   {e['balance_means']}")
    print("\nStop before: " + ", ".join(plan["stop_before"]) + ". The CA does these.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
