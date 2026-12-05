# Financey user guide

For partners, reviewers and accountants at a CA firm. Read the "Daily work" section first; the
rest is reference.

Live app: https://financeywork.ample.run · Marketing site: https://financey.ample.run

## The idea in one paragraph

Clients send bills, receipts and bank statements. Financey's agents read them, write the journal
entries, match the bank and prepare reports and tax workpapers. **Nothing reaches the books until a
person approves it.** Your job moves from typing to checking.

## Who can do what

| Role | Who | Can |
|---|---|---|
| Partner | Firm admin | Everything, on every client. The only one who can reopen a closed month. |
| Reviewer | Assigned per client | Approve or reject the agents' work, and close the month, for their clients. |
| Accountant | Assigned per client | Upload, run agents, send a month for review. Cannot approve or close. |
| Client user | The client's own staff | Upload documents and see their own company only. |

Each client's data is walled off inside the database. A person not assigned to a client cannot see
it even by typing its address.

## Daily work

1. **Sign in.** You land on **Today**.
2. **Today** shows, across all your clients:
   - what is waiting for approval, riskiest first;
   - documents the agents could not read cleanly;
   - customers who are late paying, largest first;
   - bills due in the next 7 days;
   - tax deadlines in the next 30 days;
   - last month's close status for every client.

   Each card at the top opens the screen where you deal with it.
3. **Approve.** High-risk items (large amounts, possible duplicates, low confidence) are listed
   first; look at each one. Low-risk items can be approved together with **Approve N low-risk**,
   then **Yes, approve**. Rejecting always needs a reason, so the accountant knows what to fix.
4. **Upload** new documents on **Documents**. Pick the client and the kind of document.

## Month-end close

Each client's month moves through three steps:

```
Open  ──Send for review──▶  In review  ──Close month──▶  Closed
                              │                            │
                              └──Send back──▶ Open         └──Reopen (partner, with a reason)──▶ Open
```

- **Send for review**: any accountant or reviewer on the client.
- **Close month**: only the client's reviewer or a partner, and only when nothing is left open.
  Today lists what is stopping it:
  - journal entries still waiting for approval;
  - bank lines not matched or explained;
  - bank lines marked as exceptions;
  - bank matches waiting for approval.
- **Closed** months cannot take new entries. A partner can reopen one, but must write why; the
  reason goes into the audit log.

## Cash Forecast (Insights → Cash Forecast)

The next 13 weeks of cash for one client, with three lines:

- **Expected:** customers pay on the due date. Up to 30 days late, they pay in week 1; 31 to 90
  days late, in week 4; more than 90 days late is left out (shown separately).
- **Best case:** every customer pays, including the very late ones.
- **Worst case:** customers pay two weeks late and only four fifths of what they owe; regular
  costs are a tenth higher.

Bills are paid on their due date (overdue ones in week 1). Regular costs are the average monthly
salaries, rent and bank charges of the last three full months. Cash today is the balance of Cash in
Hand (1100) and Bank Accounts (1110).

Only approved entries count. If the expected line goes below zero you see a red warning; if only
the worst case does, an amber one.

## Tax Returns (Insights → Tax Returns)

Income tax returns for every kind of taxpayer: worked out, checked against FBR's record, approved,
confirmed by the taxpayer, then filed by you in IRIS. **Who is filing** decides the form:

- an **individual** (salaried, business, landlord, pensioner, investor, freelancer or exporter): CNIC;
- a **firm or AOP**: NTN;
- a **company**: NTN.

**What you need from the taxpayer:** CNIC, the employer's salary certificate, the bank's profit and
tax certificate, and the tax shown in IRIS for the year. For the wealth statement: net assets at the
start and end of the year and personal expenses.

1. **New return.** Pick the client and **Who is filing**, type the name, the CNIC (individuals) or
   NTN (firms and companies), and the tax year. Financey keeps only `12345-•••••••-1` of a CNIC.
2. **Papers (one drop, one click).** The **Taxpayer's papers** card lists what to collect, and ticks
   each one off as it arrives: CNIC, salary certificate, bank profit certificates, tax certificates
   (electricity, phone, vehicle, property), last year's wealth statement, bank statements, and the
   assets, loans and household spending. Drop all the papers in at once and press **Add and read**.
   Financey sorts each paper and reads its amounts, showing the words it read each one from. Under
   **Figures found** it lists what it would put on the return (old → new, and which paper). Press
   **Use these N figures** and they are filled in. Check each against its paper.
   - Text PDFs are read. Scans and phone photos are kept with the return, marked **Type its figures**.
   - The **In IRIS** column is never filled from a paper: what FBR holds is checked in IRIS.
   - The same file cannot be added twice. Papers can be removed while the return is a draft.
3. **Figures.** Enter salary, bank profit and each tax already deducted, twice: the amount on the
   certificate and the amount IRIS shows. Press **Save and work out**. The tax appears at the top, with
   every step of the working.
   - If the certificate shows more tax than IRIS, Financey claims the IRIS amount and tells you to ask
     the employer or bank to file the rest. Claiming more than FBR holds brings a notice.
   - Open the heads that apply, each under its own rule:
     - **Business**: taxable profit and turnover, with the minimum tax rate for the sector.
     - **Rent**: gross rent and allowed expenses.
     - **Pension and other income**.
     - **Savings and shares**: dividends and profit on debt.
     - **Capital gains**: shares, plot, house or flat, with the dates bought and sold.
     - **Exports and abroad**: PSEB IT or services exports, foreign income and tax paid there.
     - **Zakat, donations and pension fund**.
   - Companies add the kind (small, banking, other). Firms of professionals are marked as such.
   - Income with no rule here, or more than Rs 5 million of bank profit: Financey stops and says a CA
     must prepare it by hand.
   - **For the reviewer to check** lists points the rules leave to a person, for example alternative
     corporate tax (s.113C), which is not worked out.
   - **Wealth check** shows whether start + income − tax − expenses equals the end. IRIS will not take
     the wealth statement until this is nil.
4. **Send for review.** Figures lock.
5. **Approve** (the client's reviewer or a partner, not the person who sent it).
6. **Taxpayer confirms.** Either they sign in and press **Yes, these figures are right**, or you press
   **Send on WhatsApp** (a short Roman Urdu message with the totals only, no CNIC), and when they reply
   OK you record it, for example "OK on WhatsApp, 04/12/2026".
7. **File in IRIS** from your firm's own login. Two ways:
   - **Automatically.** Once approved and confirmed, the **Fill IRIS automatically** card appears.
     Press **Download fill plan** and **Get the IRIS Filer skill** (install it once in Claude). Sign in
     to IRIS yourself in Chrome, then ask Claude (with Claude in Chrome) to "fill IRIS" with the plan.
     Claude opens the draft return, types each amount by its label, reads it back, and compares IRIS's
     tax with Financey's. If IRIS already shows a different figure, Claude asks before changing it.
     It **stops before Submit, the PIN/OTP and any payment**; those stay with you.
   - **By hand.** The **Filing in IRIS** card lists each figure; tap one to copy it.

   Compare the tax IRIS works out with Financey's before going on. If tax is due, pay it through a
   payment slip (PSID) and enter the CPR number. Then press Submit and enter your PIN.
8. **Mark as filed** with the reference IRIS shows. The return is then final; a correction is a new
   return.

Rates in Financey: tax year 2026 (July 2025 to June 2026), from the Finance Act 2025 as summarised by
KPMG and RACO:

- **Individuals.** Salaried slabs 0% to 35%; business slabs 0% to 45%. Professional firms are capped
  at 40%.
- **Surcharge.** 9% for salaried individuals, 10% for others, above Rs 1 crore.
- **Companies.** 29%; small companies 20%; banks 39%.
- **Super tax.** 1% to 10% above Rs 150 million.
- **Minimum tax.** On turnover.
- **Separate rates** for bank profit, dividends, capital gains, pension and exports.

Tax year 2027 will be added once a CA has checked the Finance Act 2026 rates. What else a firm does,
and what comes next: [ca-firm-automation-research.md](ca-firm-automation-research.md).

Why Financey does not ask for the taxpayer's IRIS password: see [security.md](security.md).

## AI for the agents (Settings)

Without a key the agents run in **Sandbox**: fixed rules that read only digital files and say so on
every result. A partner can switch them to a real AI model:

1. Get a key. **Google Gemini** has a free tier: sign in at aistudio.google.com/apikey and press
   **Create API key**. **Groq** (console.groq.com/keys) and **OpenRouter** (openrouter.ai/keys) work
   too.
2. In Financey open **Settings → AI for the agents**, choose the provider, paste the key and press
   **Check and save**. Financey asks the provider whether the key works before saving it.
3. The key is kept encrypted in the database vault. Nobody can read it back; only the agent worker
   uses it. The screen shows only its last four characters.
4. Leave **Model** as `auto`. The agents then use the provider's main model to read documents,
   choose accounts and write reports, and its smaller model to sort questions and draft
   reminders. Each model has its own free limit, so the work lasts longer on a free key. Write a
   model name instead to use that model for everything.
5. **Settings → AI use** (partners only) shows the last 30 days: calls, calls that did not work,
   and tokens, by model, step and agent. A call that did not work still counts against a free
   limit.

Groq's current models read text only: digital PDFs and CSV files, not photos or scanned PDFs. Use
Gemini for those.

Use a free key with demo data only: free tiers can use what is sent to improve the provider's
products. Whatever the AI reads is still checked by the rules and approved by a person.

## The other screens

| Screen | What it is for |
|---|---|
| Overview | Firm-wide figures: clients, revenue, collection rate, agent activity |
| Clients | Add a client, see who works on it, its months |
| Approvals | Every item waiting for a decision, and recent decisions with who decided |
| Agent Workforce | What each of the eight agents did and is doing; retry a failed run |
| Documents | Upload; see what the agent read, field by field, with confidence |
| Bookkeeping | Draft, posted and reversed journal entries. A reviewer or partner can reverse a posted entry, with a reason |
| Ledger | Trial balance as at any date, general ledger per account with running balance, chart of accounts. Firm staff only |
| Compliance Calendar | Every client's due dates by month. Add the standard Pakistan dates (sales tax, advance tax, annual return) or your own; mark each done with a note |
| Bank Reconciliation | Bank lines and the matches proposed for them |
| Accounts Payable / Receivable | Open bills and invoices by age; reminder drafts |
| Financial Reports | P&L, balance sheet, cash flow for a month |
| Budget vs Actual | Each income and expense account against its budget, for a month or the tax year to date; set the budget in whole rupees. Firm staff only |
| CFO Intelligence | Ask a question in plain words; the answer lists its sources |
| Tax Preparation | Sales tax and withholding workpapers from CA-approved rates; deadlines |
| Audit Evidence | Which entries have their document and approval; what is missing; unusual entries (round sums, Sunday dates, new vendors, amounts far above a vendor's usual, the same amount paid twice in a week), found by plain rules |
| Activity Log | Every change, by whom and when. Nothing in it can be edited or deleted |

## What Financey never does

- Post an entry, pay anyone or file a return on its own. It never presses Submit in IRIS.
- Ask for or keep IRIS passwords or PINs.
- Use a tax rate a CA has not approved.
- Show one client's data to another client's people.
- Make up a figure: every number comes from a document or the books.

## Known limits today

- The papers reader reads text PDFs by their labels (salary, bank profit, withholding, wealth
  statement). Scans and photos need their figures typed. Business, rent and company figures are typed
  from the accounts.
- Not covered by the tax rules, so sent to a CA:
  - alternative corporate tax (s.113C), which is flagged but not worked out;
  - fixed-tax regimes such as builders and developers;
  - non-residents, NPOs and trusts;
  - agricultural income, which the provinces tax.
- The IRIS Filer skill follows FBR's IRIS help and 2026 filing guides; it has not yet been run on a
  live IRIS account. If a screen differs, Claude follows the screen and tells you.
- The agents run in **Sandbox mode** (fixed rules, no AI) until a partner adds an AI key in Settings.
- On the live app, uploads are read only once the agent service is hosted with its database key (see
  README, "Hosted backend").
- Reminders are drafted, not sent. There is no QuickBooks or Xero connection yet.
- A forgotten password is reset by a partner; there is no self-service reset.
