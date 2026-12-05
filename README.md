# Finance Operations Platform

AI finance operations for a Pakistan-based accounting firm. Eight agents prepare the work;
the Chartered Accountant's team reviews and approves it. Nothing an agent proposes reaches the
books without a person's approval, no money is ever moved, and nothing is ever filed.

## What works today

| Agent | What it does | Where |
| --- | --- | --- |
| 1 Document Intelligence | Reads invoices, bills, receipts (PDF, photo) and bank statements (PDF, CSV); confidence per field; missing fields; duplicates | Documents |
| 2 Bookkeeping | Balanced draft entries with reasoning and source; records payables and receivables; flags unusual amounts and duplicates | Bookkeeping, Approvals |
| 3 Bank Reconciliation | Matches bank lines to invoices with a settlement entry each; proposes entries for bank-only lines; exceptions and missing payments | Bank Reconciliation |
| 4 Payables / Receivables | Ageing both ways; overdue lists; reminder drafts a person approves and sends | Accounts Payable / Receivable |
| 5 Financial Reporting | P&L, balance sheet, cash flow, KPIs, month-on-month, commentary limited to the statements' own figures | Financial Reports |
| 6 CFO Intelligence | Answers questions from the books with the records behind them | CFO Intelligence |
| 7 Tax Preparation | Draft workpapers from posted entries and CA-approved rules only; missing documents; deadlines | Tax Preparation |
| 8 Audit Evidence | Every posted entry linked to its document and approval; gaps and inconsistencies | Audit Evidence |

The **orchestrator** chains them (document -> bookkeeping or reconciliation -> approval), runs
month-end (agents 4, 5, 7, 8), retries temporary failures and logs every step. Uploading a
document queues the pipeline automatically.

**AI provider.** A partner adds a key in Settings → "AI for the agents". The choices are Google
Gemini or Groq (both have free tiers) and OpenRouter. The key is checked with the provider and kept
in Supabase Vault.

With `ANTHROPIC_API_KEY` set on the worker, the agents use Claude (structured outputs, refusal
fallback). `FINOPS_AI_PROVIDER` and `FINOPS_AI_KEY` also work on the worker.

Without a key the agents run in a labelled **Sandbox** mode: rule-based readers for digital PDFs
and CSV exports, which say so instead of guessing on photos or scans. Figures in reports,
CFO answers and tax workpapers are computed from posted entries in both modes; AI text that
introduces a number of its own is replaced by the plain figures.

**For the firm's day.** Today (everything waiting, riskiest first), month-end close with
blockers, bulk approval of low-risk items, a 13-week cash forecast, and **Tax Returns**: FBR
returns for individuals (salary, business, rent, pension, savings, capital gains, exports), firms
and companies, worked out, checked against IRIS, approved, confirmed by the taxpayer and
filed by the CA from the firm's own IRIS login. The taxpayer's papers go in with one drop and their
figures onto the return with one click; an approved return downloads an **IRIS fill plan** that the
`skills/iris-filer` Claude skill types into IRIS, stopping before Submit, PIN and payment. See
`docs/user-guide.md` and `docs/security.md`.

**Controls.** Row level security on every table; posting happens only inside `decide_approval`
(balanced entries, open periods); posted books are never edited or deleted, only reversed; an
append-only audit log; tax rules need a reviewer, a rate and a stated source.

## Hosted backend

Supabase project `kqauglbcswalmxuerbrb` (the owner's own project). The three files in
`supabase/migrations/` were applied there on 15/11/2026 through a temporary setup function that
was dropped afterwards, so Supabase's migration history table does not list them; run
`supabase migration repair --status applied <version>` for each before using `supabase db push`.
Users, all table data and the 124 document files were copied from the earlier project, with row
counts, ledger totals and file checksums compared.

The earlier project **finance-ops** (`elcjnosoqopgfllutukc`, ap-south-1) is kept unchanged as a
backup. The web app uses only the public URL and publishable key (`apps/web/.env.local`, not
committed). The agent worker needs the project's secret key, which is set only in the worker's
hosting environment, never in the repo.

## Live site

- https://financeywork.ample.run (Ample app "Financey Work"): the app, deployed from `apps/web`
  with `npm install`, `npm run build` and `npm run start` on Node 22. The two
  `NEXT_PUBLIC_SUPABASE_*` values are set as environment variables on the app and point at the
  project above.
- https://financey.ample.run: the marketing website (a separate static site).
- https://finance-ops-pk.netlify.app (Netlify project `finance-ops-pk`): the earlier host, still
  up and still reading the earlier **finance-ops** project.

**Database updates still to run on the hosted project.** Run
`supabase/migrations/20261206090000_every_taxpayer.sql`, then `20261206100000_ai_settings.sql`, then
`20261207090000_ledger_integrity.sql`, then `20261208090000_compliance_calendar.sql`, then `20261209090000_budgets.sql`, then `20261210090000_ai_usage.sql`, in the SQL Editor. Until then the live app works as before: individuals' salary and bank-profit
returns only, and screens say what needs the update.

**Agent service (not hosted yet).** `apps/api` runs as a web service:
`python3 -m uvicorn app.main:app --host 0.0.0.0 --port <port>`. It needs these settings:

- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`;
- `SUPABASE_SECRET_KEY`, set by the owner on the host only;
- `DRAIN_TOKEN`, `ENVIRONMENT=production`, `CORS_ORIGINS`.

The web app then gets `AGENT_API_URL` (the service's address) and `AGENT_DRAIN_TOKEN` (the same
token). It wakes the service after uploads, approvals and retries. Until the service is hosted,
uploads queue but are not processed online.

## Layout

- `supabase/` migrations and pgTAP tests (154 checks)
- `apps/api/` FastAPI service, the eight agents (`app/agents/`), the worker (`app/worker.py`); 69 tests
- `apps/web/` Next.js dashboard; 78 unit tests, 28 browser tests at desktop and phone sizes
- `docs/` user guide, security, test checklist, and research on what else to automate for CA firms
- `skills/iris-filer/` Claude skill that fills an approved return into FBR IRIS (zipped to `apps/web/public/iris-filer.zip`)
- `scripts/` demo seeds (everything in them is invented), backup, restore and the restore drill
  ([docs/backup-and-restore.md](docs/backup-and-restore.md))

## Run it locally

Needs Docker, Node 22 with pnpm, Python 3.12+ with uv.

```bash
pnpm install
pnpm db:start && pnpm db:reset && pnpm db:test

cd apps/api && uv sync
export SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SECRET_KEY=... SUPABASE_PUBLISHABLE_KEY=... SEED_PASSWORD=<12+ chars>
uv run python ../../scripts/seed.py            # people, clients, chart of accounts, periods
uv run python ../../scripts/seed_activity.py   # 124 documents through the real agents
uv run python -m app.worker                    # keep the agents running
uv run pytest -q                               # FINOPS_INTEGRATION=1 for the end-to-end checks

cd ../web && cp .env.example .env.local && pnpm build && pnpm start
SEED_PASSWORD=... pnpm test:e2e
```

Demo logins (password = `SEED_PASSWORD`): `ayesha.siddiqui@demo-firm.test` partner,
`bilal.ahmed@demo-firm.test` accountant, `sana.malik@demo-firm.test` reviewer,
`hamza.qureshi@demo-firm.test` accountant, `imran.sheikh@indus-textile.test` client user.

## Still to do before a pilot

- Connect each client's ERPNext site as the ledger of record (the internal ledger is used until then)
- Test reading with a real AI key on real Pakistani scans and photos
- Two-step sign-in setup screen; inviting people and changing roles from Settings
- Hosting: Vercel (web), a small container for the API and the worker, Supabase project; a weekly
  backup run by the firm (`scripts/backup.sh`) until the project is on a plan with its own backups
- Tax year 2026 rules (every taxpayer) checked and approved by the firm's CA; tax year 2027 rules added
- Next work, in order: [docs/ca-firm-automation-research.md](docs/ca-firm-automation-research.md)
