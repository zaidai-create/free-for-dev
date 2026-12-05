# How to check that Financey works

Open https://financeywork.ample.run in a private browser window. Demo logins (passwords were given
separately, not in this file):

| Login | Role |
|---|---|
| `partner@finance-ops.test` | Partner (admin) |
| `sana.malik@demo-firm.test` | Reviewer |
| `bilal.ahmed@demo-firm.test` | Accountant |
| `imran.sheikh@indus-textile.test` | Client user (Indus Textile Traders) |

The data is invented demo data for four companies, June to November 2026.

Tick each line. If what you see differs from "Expect", note the step number.

## A. Sign-in

| # | Do | Expect |
|---|---|---|
| A1 | Open the site without signing in | The sign-in page, with a ledger entry on the right that writes itself and gets a "Balanced · Approved" stamp |
| A2 | Type a wrong password | "That email and password do not match an account." Nothing says whether the email exists |
| A3 | Type a password, click the eye icon | The password becomes visible; click again to hide |
| A4 | Turn Caps Lock on and type in the password box | "Caps Lock is on." |
| A5 | Sign in as the partner | You land on **Today** |

## B. Today

| # | Do | Expect |
|---|---|---|
| B1 | Read the cards at the top | Counts of items to approve, documents to check, overdue amount, bills due, tax deadlines |
| B2 | Click any card | It opens the matching screen |
| B3 | Look at "Waiting for your approval" | High-risk items first; the risk counts add up to the total |
| B4 | Look at "Month-end" | One row per client for last month, with its status and what still blocks closing |

## C. Approvals (as the partner or reviewer)

| # | Do | Expect |
|---|---|---|
| C1 | Click **Approve N low-risk**, then **Yes, approve** | "N approved." The low-risk items leave the list; high-risk ones stay |
| C2 | On Approvals, reject an item without a reason | You are asked to give a reason |
| C3 | Reject with a reason | It moves to "Recently decided" with your name and the reason |
| C4 | Sign in as the accountant and open Approvals | Items are visible but there are no Approve or Reject buttons |

## D. Month-end close

| # | Do | Expect |
|---|---|---|
| D1 | As the accountant, on Today | "Send for review" or "Send back", but never "Close month" |
| D2 | As the reviewer, a month that lists blockers | "Close month" is greyed out |
| D3 | As the reviewer, a month with nothing left open, click **Close month** | "Month closed." The status changes to Closed |
| D4 | As the reviewer, look at a closed month | Only a lock and "Closed"; no reopen button |
| D5 | As the partner, click **Reopen**, leave the reason empty | It will not reopen without a reason |
| D6 | As the partner, reopen with a reason | "Month reopened."; the Activity Log shows the reason |

## E. Cash Forecast

| # | Do | Expect |
|---|---|---|
| E1 | Insights → Cash Forecast, pick a client | Four figures, a chart with three lines, a 13-row table |
| E2 | Check one row | Expected balance = previous expected balance + Money in − Money out |
| E3 | Read "How this is worked out" | The rules match the user guide; the amount left out for very late customers is shown |
| E4 | Compare "Cash and bank today" with the latest Financial Reports balance sheet | Equals Cash in Hand + Bank Accounts there, if nothing has been posted since |

## E2. Tax Returns

| # | Do | Expect |
|---|---|---|
| R1 | As the accountant: Tax Returns → New return, CNIC `35202-1234567-1` | The return shows `35202-•••••••-1`; the full number appears nowhere |
| R2 | Salary `12.5`, Save | "Salary: write whole rupees…"; `12.5` is still in the box |
| R3 | Salary 2,500,000; Salary (149) certificate 185,000, IRIS 170,000; Save | Tax to pay Rs 15,000; amber "Certificate and FBR's record do not match" |
| R4 | Send for review | Figures lock; no Approve button for the accountant |
| R5 | As the reviewer: Approve | "Approved. Now ask the taxpayer to confirm." A Roman Urdu message with Send on WhatsApp |
| R6 | As the client user: open the return | Totals and "Yes, these figures are right"; no editing, no IRIS card |
| R7 | Confirm, then as the reviewer: reference `TEST-1`, Mark as filed | "Marked as filed."; History lists every step with names |
| R8 | As an accountant not on the client, open the same address | "Page not found" |
| R9 | New return; drop the four PDFs in `apps/web/e2e/fixtures/` into Taxpayer's papers; Add and read | "4 of 4 added."; each paper shows its kind and amounts; checklist ticks |
| R10 | Use these 6 figures | Salary 2,500,000, bank profit 100,000, net assets 2,000,000; 149/151/235 lines; IRIS column empty; papers "Used" |
| R11 | After approval and the taxpayer's confirmation, as the reviewer: Download fill plan | A JSON file with the masked CNIC only; `python3 skills/iris-filer/scripts/check_plan.py <file>` prints the fill list |
| R12 | As the client user, open `<return address>/iris-plan` | Refused (403) |
| R13 | New return, Who is filing: Company, NTN `1234567-8`; business profit 50,000,000, turnover 2,000,000,000, minimum tax 1.25%; 153 certificate 5,000,000; Save | Minimum tax Rs 25,000,000 applies; Rs 20,000,000 to pay; "For the reviewer to check" mentions s.113C |
| R14 | New return for a person: salary 2,000,000, rent 600,000, dividends (15%) 100,000, a share sale bought 01/08/2024 sold 01/03/2026 with gain 500,000; Save | Salaried slab tax Rs 208,000; dividends and the gain taxed separately; figures still there after reload |
| R15 | As the partner: Settings → AI for the agents; paste `abc`; Check and save | "Paste the whole API key." Nothing saved |
| R16 | As the accountant: Settings | Shows the provider in use; "A partner sets or changes the key." No form |

## F. Data isolation

| # | Do | Expect |
|---|---|---|
| F1 | Sign in as the client user | Only Indus Textile Traders appears anywhere |
| F2 | As the client user, open another client's address (copy one from the partner's Clients page) | "Page not found" |
| F3 | As the accountant, open Clients | Only the clients the accountant is assigned to |

## G. Records

| # | Do | Expect |
|---|---|---|
| G1 | Open Activity Log after the steps above | Each approval, close and reopen, with who and when |
| G2 | Open Bookkeeping → Posted | Approved entries are posted; every entry's debits equal its credits |
| G3 | As the partner, open Ledger | Trial balance shows "Balances"; clicking an account opens its general ledger with a running balance |
| G4 | As the accountant, open a posted entry → Reverse, give a reason | "Only this client's reviewer or a partner can reverse an entry." |
| G5 | As the reviewer, do the same | Entry shows Reversed with the date and reason; its reversal is posted today; the trial balance still balances |
| G6 | As the client user, open /ledger | "The ledger is kept by your accountants", no tables |
| G7 | As the accountant, Compliance Calendar → Indus → Add to calendar (3 months) | Sales tax Annex-C, payment and return for each month, with "Source: FBR…"; a second click says they are already there |
| G8 | Mark one done with a note, then open the Done tab | Shows the note and when it was done; Open again moves it back |
| G9 | As the client user, open Compliance Calendar | Own dates only; no Mark done and no forms |
| G10 | As the accountant, Budget vs Actual → Indus → October 2026 → Set the budget: Sales 4,000,000, Rent 150,000 → Save | Report: Sales +Rs 385,550 Better; Rent +Rs 25,750 Worse; Net profit row |
| G11 | Type 150000.50 as an amount | "…is not an amount in whole rupees." |
| G12 | As the reviewer, Audit Evidence → Indus → Build package (any month with entries) | "Unusual entries" lists Sunday dates and other findings, each with its rule and a link to the entry; the monthly salary is not called a round sum |
| G13 | As the partner, Settings → AI use | With no AI key: "No AI calls…". With a key, after an upload: calls and tokens by model and step |
| G14 | As the accountant, Settings | No AI use section |
| G15 | As the partner, Settings → AI for the agents → provider Gemini | Model shows `auto`, with the two models it uses |

## For a developer

Automated checks, from the repository root:

```
pnpm db:test                         # 203 database checks: tax returns, papers, every taxpayer, AI key, ledger, calendar, budgets, AI use
cd apps/web && npx vitest run        # 102 unit checks: tax maths for every taxpayer, ledger maths, due dates, budgets, AI models
cd apps/api && uv run pytest -q      # 84 agent checks, including the Gemini/Groq/OpenRouter providers, usage and unusual entries
SEED_PASSWORD=... SUPABASE_URL=... SUPABASE_SECRET_KEY=... SUPABASE_PUBLISHABLE_KEY=... \
  npx playwright test --trace off    # 42 browser checks against a seeded local database
SEED_PASSWORD=... scripts/restore_drill.sh   # backup, restore into a second empty stack, compare every table, file and sign-in
```
