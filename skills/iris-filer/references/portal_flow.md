# IRIS route for a salaried return (tax year 2026)

Sources, read 04/12/2026:
- FBR, "Iris help" (e.fbr.gov.pk/SOP/SideLinks/Iris_help.pdf) and the IRIS FAQ
- ICT, "IRIS 2.0 Income Tax Return Filing 2026: Salaried Persons Guide" (13/08/2026)
- Minute Mirror, "How to file your tax return online in Pakistan: FBR IRIS step-by-step guide for
  2026" (28/10/2026)

IRIS changes between versions and the sources do not agree on every label. Find controls by their
**visible label**. Steps marked **CA** are never done by Claude.

## Route

1. **CA**: open `https://iris.fbr.gov.pk` and sign in: registration number (CNIC for individuals) or
   the practitioner's own login, password, then the OTP sent to the registered mobile or e-mail.
   Sessions time out after about 15 minutes idle; if IRIS signs out, the CA signs in again and the
   draft is reopened from **Drafts**.
2. Left menu **Declaration** → **Returns/Statements (Original)** (older versions: the arrow beside
   **Drafts**, then **Declaration**).
3. **Normal Return** → tax year from the plan → form **114(1)** ("Return of Income filed voluntarily
   for complete year"). IRIS may suggest the simplified **114(I)** form for salaried people; use what
   the CA chooses.
4. The draft opens with tabs. Typical tabs and labels:
   - **Computations / Employment**: *Pay, Wages or Other Remuneration* (salary, including arrears, as
     on the salary certificate).
   - **Profit on debt** (section 7B): profit on bank deposits.
   - **Tax Chargeable/Payments** / **Adjustable Tax**: tax deducted by the employer under section 149,
     by the bank under 151, and other withholding (235 electricity, 236 phone, 231B vehicle,
     236C/236K property). IRIS often prefills these from withholding statements.
   - **Tax credits** (section 60 Zakat, 63 pension fund, teacher/researcher rebate): only if the plan
     has them. The current Financey plan has none.
   - **Wealth Statement (116(2))**: assets and liabilities on 30 June, *Personal Expenses*, and the
     **Wealth Reconciliation** whose unreconciled amount must be nil before IRIS lets the return be
     submitted.
5. **Calculate** (where shown) → **Save**. The draft stays under **Drafts**.
6. **CA**: if tax is payable, **Create PSID**, pay it through a bank, ATM or banking app, and check
   the payment shows on the draft (some guides say to enter the CPR number in the return).
7. **CA**: **Submit** → PIN/OTP. The return moves to **Completed Tasks**; download the
   acknowledgement and enter its reference in Financey.

## Known differences

Add a dated line here whenever the screen differs from the above.
