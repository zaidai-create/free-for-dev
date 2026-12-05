# Changelog

## Backup and restore (05/12/2026)

- `scripts/backup.sh` backs up the Supabase project to a folder:
  - database roles, schema and every row;
  - the migration history;
  - the uploaded documents (`scripts/storage_files.py`);
  - a row count and fingerprint of every table, and SHA-256 sums of every file.
  The database password is never written to the folder. `backups/` is ignored by git.
- `scripts/restore.sh` restores into a new, empty project only. It refuses a project that
  already has tables, and a backup whose checksums fail. It loads in one transaction, compares
  every table with the backup, then uploads and checks every document.
- `scripts/restore_drill.sh` runs the whole thing on one computer. It restores into a second,
  empty local stack and signs in as the partner on both. Passed on 05/12/2026:
  - 30 tables matched row for row;
  - 165 documents were restored and checked;
  - the partner saw the same 10 clients, 233 entries and 137 documents on both.
- Runbook: [docs/backup-and-restore.md](docs/backup-and-restore.md). It covers what is in a
  backup, how to keep it safe, the schedule, and the steps after a restore (new keys, the AI
  key again, auth settings).

## Financey logo (05/12/2026)

- The owner's logo is now used throughout: the folded-ribbon F, the wordmark with its rising arrow,
  and "Automate · Manage · Grow". Its green is turned to the app's blue and its black background
  removed; the shapes and letters are the owner's own.
- Where it appears:
  - the sidebar and the phone's top bar: the F and the wordmark in white;
  - the sign-in page: the whole logo, with dark letters in light mode and white in dark mode;
  - the browser tab icon and the phone home-screen icon.
- The original is kept in `docs/brand/financey-logo-original.png`. `scripts/recolor_logo.py`
  makes the app's files from it again.

## Unusual entries, AI use and current AI models (05/12/2026)

- **Unusual entries** in the Audit Evidence package (`apps/api/app/agents/anomalies.py`). Plain
  rules, not AI; each finding names its rule and links to the entry:
  - a round sum of Rs 100,000 or more in whole Rs 10,000s, unless the same memo and amount was
    posted before (a monthly salary or rent);
  - an entry dated on a Sunday;
  - the first entry for a vendor;
  - more than three times the vendor's usual (median) amount, with at least three earlier entries;
  - the same amount to the same vendor within 7 days, from a different document.
  The Audit page shows them under **Unusual entries**, with a count beside Missing evidence and
  Inconsistencies. Packages built before this show no count.
- **AI use** (Settings, partners only): calls, failed calls and tokens for the last 30 days, by
  provider, model, step and agent, as each provider reported them. Nothing is recorded in Sandbox.
  The rows hold counts only: no prompt, answer or key.
- **Model routing**: with the model set to `auto` (now the default), the light steps (sorting a
  question, drafting a reminder) use the provider's smaller model, which has its own free limit;
  reading documents, choosing accounts and writing reports stay on the main model. A model written
  by name is used for every step.
- **Current models.** Checked against Google's, Groq's and OpenRouter's own pages on 05/12/2026:
  - Gemini `gemini-3.8-flash` and `gemini-3.5-flash-lite` (`gemini-2.5-flash` is deprecated);
  - Groq `openai/gpt-oss-120b` and `openai/gpt-oss-20b` (the Llama 4 Scout default was shut down
    on 17/07/2026). These read text only, so photos and scans need Gemini;
  - OpenRouter `google/gemini-3.8-flash` and `google/gemini-3.5-flash-lite`.
  A retired model saved in Settings is read as its replacement, and Settings says so.
- Migration `20261210090000_ai_usage.sql`: the `ai_usage` table (written only by the agent
  worker, read only by partners) and `ai_usage_summary`.
- Tests:
  - 9 pgTAP checks (`012_ai_usage`);
  - 18 API checks: anomaly rules, usage counting, routing and saving;
  - 1 API integration check: the audit agent on the seeded ledger;
  - 3 unit checks;
  - 3 browser checks.
- Real calls to Gemini, Groq, OpenRouter and Claude are tested only against recorded-shape
  responses, not live, because no key was available.

## Budget vs actual (05/12/2026)

- **Budget vs Actual** (Insights): for each income and expense account, the budget, the posted
  actual, the difference, and whether it is better or worse than planned. More income is better;
  more spending is worse. Totals for income and expenses, and net profit. Shown for one month or
  for the tax year to date (from July).
- **Set the budget** for a month, in whole rupees. It can apply to that month only, to every month
  until June, or to 12 months. A blank box leaves an account as it is; 0 removes its budget.
- Firm staff only, like the ledger it is compared with; client users are pointed to their
  accountants.
- Migration `20261209090000_budgets.sql`:
  - a `budgets` table (one row per client, account and month; paisa; not negative);
  - `set_budget`, which accepts only the client's own income and expense accounts and only from
    the client's staff;
  - an audit trigger, and no direct write policies.
- Tests: 13 pgTAP checks (`011_budgets`), 6 unit checks (`lib/budget.ts`) and 3 browser checks.

## Compliance calendar (05/12/2026)

- **Compliance Calendar** (Insights → Compliance Calendar): every client's due dates by month,
  with Overdue, To do, Done and All tabs, and counts for overdue, due in 7 days and due in 30 days.
  Each date shows its weekday and its source.
- **Standard due dates** for a client, for the next 3, 6 or 12 months (`src/lib/pk-deadlines.ts`,
  8 unit tests):
  - from FBR's due-date pages (read 05/12/2026): sales tax Annex-C on the 10th, payment on the
    15th and return on the 18th of the next month; income tax return by 30 September for
    individuals and AOPs, and by 31 December for companies;
  - advance tax (s.147) on 25 September, 25 December, 25 March and 15 June, marked for a CA to
    confirm because no FBR page lists them;
  - withholding statements (s.165) are left out, because published calendars disagree on the
    day. The firm adds them as its own deadlines once confirmed.
  - Sales tax is ticked by default only for a client with an STRN. Adding the same months twice
    adds nothing.
- **Mark done** with a note (for example the CPR or PSID number), recording who and when.
  **Open again** undoes it. Client users see their own dates but cannot change them.
- Today says "N deadlines overdue" in red and links to the calendar; Tax links to it too.
- Migration `20261208090000_compliance_calendar.sql`:
  - new columns `rule_code`, `source`, `done_by`;
  - `add_compliance_deadlines` and `set_compliance_deadline_done`, for the client's staff only;
  - an audit trigger. There are still no direct write policies.
  - 14 pgTAP checks (`010_compliance_calendar`).

## Ledger and reversals (05/12/2026)

- **Ledger** (Workspace → Ledger), for the firm's staff:
  - **Trial balance** as at any date, with a "Balances" check that shows the difference if the
    totals ever disagree.
  - **General ledger** per account and date range, with the opening balance, a running balance,
    and links to each entry and its source document.
  - **Chart of accounts** by type, with today's balance.
  - Posted entries only: drafts waiting for approval are never counted. Client users are pointed
    to Financial Reports, because the raw journals stay with the firm.
- **Reverse** on a posted entry in Bookkeeping. Only the client's reviewer or a partner can
  reverse, and a reason is required. An equal and opposite entry is posted today; the original
  stays on the books, marked Reversed, with a link to its reversal. There is a new "Reversed" tab.
- Migration `20261207090000_ledger_integrity.sql`:
  - A reversal is now dated today in Pakistan time, not UTC. Before 05:00 in Karachi it used to
    fall on the previous day, possibly in a closed month.
  - It keeps the original's source document.
  - Lines with no note read "Reversal".
- Tests: 13 pgTAP checks (`009_ledger_integrity`), 7 unit checks (`lib/ledger.ts`) and 4 browser
  checks (`e2e/ledger.spec.ts`).

## Every taxpayer, and agents on a free AI key (06/12/2026)

- **Returns for every kind of taxpayer**: individuals (salaried, business, rent, pension, savings,
  shares, property, freelancers and exporters), firms/AOPs and companies, tax year 2026. "Who is
  filing" picks the form (114(1), AOP return, company return); individuals give a CNIC (masked),
  firms and companies an NTN.
- New income heads, each under its own Finance Act 2025 rule (`src/lib/pk-tax.ts`, 48 unit tests):
  business slabs (professional firms capped at 40%), the 75% salaried test, company rates (29%,
  small 20%, banking 39%), super tax (s.4C, 1% to 10% above Rs 150M), minimum tax on turnover
  (s.113, individuals from Rs 100M), surcharge 10%/9%, rent after s.15A expenses, pension (5% above
  Rs 10M), dividends (15/25/7.5%), profit on debt (20% banks, 15% other), capital gains on shares
  and property by purchase date and holding period (s.37A, s.37(1A)), exports (s.154A), Zakat,
  donation and pension-fund credits (capped), and foreign tax credit (s.103).
- Points the reviewer must check are listed on the return ("For the reviewer to check"), such as
  alternative corporate tax (s.113C), which is not worked out. Cases outside the rules still go to a CA.
- The IRIS fill plan and `check_plan.py` carry the NTN, every income line and the tax charged
  separately. Papers checklist differs for companies and firms.
- Migration `20261206090000_every_taxpayer.sql`: `taxpayer_kind`, `ntn`, `income_heads` (JSON,
  checked), CNIC-or-NTN rule, and "send for review" accepts any income head (11 pgTAP tests).
- **Agents on a real AI with a free key**: Google Gemini (free tier), Groq (free tier) and
  OpenRouter, besides Claude. A partner pastes the key in Settings → "AI for the agents"; it is
  checked with the provider, then kept in Supabase Vault (never in a table, the audit log or the
  browser). Migration `20261206100000_ai_settings.sql` (13 pgTAP tests).
- The web app wakes the agent service after an upload, approval or retry (`POST /internal/drain`,
  secret token), so work no longer waits for the next scheduled run.
- Busy or rate-limited AI providers are retried later; a refused key fails clearly.

## Taxpayer's papers and IRIS auto-fill (04/12/2026)

- **Taxpayer's papers** on each return: a checklist of what clients bring (CNIC, salary certificate,
  bank profit certificates, withholding certificates, last year's wealth statement, bank statements,
  assets and spending), one drop zone for all of them, and a reader for text PDFs that sorts each
  paper and finds its amounts by label (`src/lib/fbr-papers.ts`, 10 unit tests).
- **One click** ("Use these N figures") fills salary, bank profit, net assets and the 149/151/235/236/
  231B/236C/236K lines, summed across papers, never the IRIS column. Logged as "Figures filled from
  the papers".
- Table `tax_return_documents` with RLS, column grants, draft-only inserts, unique per file hash, and
  RPCs `mark_return_documents_used` and `remove_return_document` (14 pgTAP tests).
- **IRIS fill plan** (`/returns/[id]/iris-plan`): staff only, approved and confirmed returns only,
  masked CNIC, the amounts, the totals IRIS should show and what to stop before.
- **IRIS Filer skill** (`skills/iris-filer`, download `/iris-filer.zip`): Claude in Chrome fills the
  draft return in the CA's own signed-in IRIS, asks before changing prefilled amounts, compares the
  tax, and stops before Submit, PIN/OTP, PSID and declarations. `check_plan.py` validates a plan.
- Fixed: the return page scrolled sideways on phones when a long file name was shown.

## Personal tax returns for FBR IRIS, and security hardening (04/12/2026)

- **Tax Returns**: salaried people's income tax returns (forms 114(1) and 116(2)), tax year 2026.
  Draft → In review → Approved → Taxpayer confirmed → Filed, each step enforced in the database
  (`set_return_status`, `confirm_tax_return`, `mark_return_filed`, `discard_tax_return`) and
  written to the audit log. A reviewer cannot approve a return they sent; a filed return is final.
- Tax worked out in whole rupees from the TY2026 slabs, 9% surcharge above Rs 1 crore and 20% on
  bank profit, with each step shown. Tax deducted is checked against what IRIS holds and the lower
  amount is claimed. Cases outside its scope (other income, bank profit above Rs 5 million) go to a CA.
- Wealth check (start + income − tax − expenses = end), a Roman Urdu WhatsApp summary for the
  taxpayer (totals only), and a "Filing in IRIS" card with one-tap copy for each figure.
- Taxpayers confirm from their own login, or staff record how they confirmed.
- No IRIS password, PIN or full CNIC is stored; the database rejects a full CNIC.
- Today shows returns waiting for review or filing.
- Forms keep what was typed when a save is refused.
- Sign-in says when the database cannot be reached or there were too many tries, instead of
  blaming the password.
- Security: Next.js 16.4.5 (fixes 7 moderate advisories in 16.4.3; `pnpm audit` clean), HSTS,
  Cross-Origin-Opener-Policy and a Content-Security-Policy that blocks framing, plugins and
  off-site form posts. New `docs/security.md`.
- Tests: 116 database (24 new), 38 web unit (18 new), 23 browser (1 new, plus new pages in the
  layout check).

## Easier daily work for CA firms (24/11/2026)

- **Today**: the landing page after sign-in. Across all clients: items to approve (riskiest
  first), documents to check, overdue customers, bills due in 7 days, tax deadlines in 30 days,
  and last month's close status.
- **Month-end close** as a guarded state machine in the database (`set_period_status`,
  `period_close_blockers`): Open → In review → Closed, with the checks listed on screen; only a
  reviewer or partner closes, only a partner reopens and must give a reason; every move is audited.
  Direct status updates are no longer allowed.
- **Approve low-risk items together**, with a confirm step, on Today and Approvals. Approvals lists
  high-risk items first.
- **Cash Forecast**: 13 weeks, expected, best and worst case, from open invoices, open bills and
  regular costs, with every rule shown on the page. Whole-rupee maths with unit tests.
- New sign-in page (show password, Caps Lock warning); the app is now called Financey.
- Docs: `docs/user-guide.md`, `docs/test-checklist.md`, `docs/financey-vs-chatgpt-accounting.md`.
- Tests: 92 database (14 new), 20 web unit (11 new), 22 browser (5 new).

## Hosting on Ample (15/11/2026)

- The web app is live at https://financey.ample.run. Checked there: sign-in, all 15 screens
  answer, and a client user sees only their own company.
- Database moved to the owner's Supabase project `kqauglbcswalmxuerbrb`: schema from the three
  migrations, 6 users with the same sign-ins, 3,722 rows in 20 tables and 124 files. Row counts,
  ledger totals and file checksums match the earlier project, which is kept as a backup.

## Agents, ledger and the new dashboard (13/11/2026)

- Ledger with posting only through approval, reversal, closed periods; bank lines and
  matches with settlement entries; invoices, reminders, tax rules and workpapers, agent outputs
  and run logs; uploads queue the pipeline; staff can retry failed runs.
- All eight agents and the orchestrator, with Claude and Sandbox providers, a validation
  engine, retries with back-off and a worker.
- Dashboard redesigned after the owner's reference, with motion; working screens for every
  agent; document upload with per-field confidence.
- Demo seed runs 124 invented documents through the real agents.
- Tests: 76 database, 69 API, 9 web unit, 17 browser.

## Stage 1: foundation (12/11/2026)

- Database schema with row level security and an append-only audit log; 43 pgTAP tests.
- FastAPI service with token verification and approval endpoints; 26 tests.
- Next.js dashboard: sign-in, overview, clients, approvals, activity log, settings; 9 unit
  and 14 browser tests at desktop and phone sizes.
- Demo seed with four invented Pakistani clients.
