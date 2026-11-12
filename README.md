# Finance Operations Platform

AI finance operations for a Pakistan-based accounting firm. Agents prepare the work; a
Chartered Accountant's team reviews and approves it. Nothing an agent proposes reaches the
books without a person's approval.

## What works today (Stage 1)

- **Database** (`supabase/`): firm users, clients, staff assignments, reporting periods, a
  chart of accounts per client, documents, agent tasks, approvals and an append-only
  activity log. Row level security on every table keeps each client's data apart.
  43 database tests check isolation and approval rules.
- **API** (`apps/api/`, FastAPI): verifies sign-in tokens and talks to the database as the
  signed-in user, so the database decides access. Endpoints: `GET /health`, `GET /v1/me`,
  `POST /v1/tasks`, `GET /v1/tasks/{id}`, `POST /v1/approvals/{id}/decision`. 26 tests.
- **Dashboard** (`apps/web/`, Next.js): sign-in, Overview, Clients (list, detail, add),
  Approvals (approve, or reject with a reason), Activity log, Settings. Sections for later
  stages are listed and marked "not built yet". 9 unit tests and 14 browser tests.

Not built yet: the eight agents, document upload, the ledger link (ERPNext), reports, tax and
audit packs. See the stage plan below.

## Run it locally

Needs Docker, Node 22 with pnpm, Python 3.12+ with uv.

```bash
pnpm install
pnpm db:start                       # local Supabase; prints keys
pnpm db:reset                       # apply migrations
pnpm db:test                        # database tests

cd apps/api
cp .env.example .env                # fill in from `pnpm db:status`
uv sync && uv run pytest -q
SUPABASE_SECRET_KEY=... SEED_PASSWORD=<12+ chars> uv run python ../../scripts/seed.py

cd ../web
cp .env.example .env.local          # fill in from `pnpm db:status`
pnpm build && pnpm start            # http://localhost:3000
SEED_PASSWORD=... pnpm test:e2e     # needs fresh seed data
```

Demo logins (all invented): `ayesha.siddiqui@demo-firm.test` (partner),
`bilal.ahmed@…` (accountant), `sana.malik@…` (reviewer), `hamza.qureshi@…` (accountant),
`imran.sheikh@indus-textile.test` (client user). Password: whatever you set as `SEED_PASSWORD`.

## Stage plan

1. Architecture, database, sign-in, dashboard shell — **done**
2. Document Intelligence agent (upload, Claude + Docling extraction, duplicates)
3. Bookkeeping agent (draft entries, ERPNext drafts, materiality routing)
4. Bank Reconciliation agent
5. Payables / Receivables agent
6. Financial Reporting agent (figures from the ledger only)
7. CFO Intelligence agent
8. Tax Preparation and Audit Evidence agents (CA-approved rules only)
9. Orchestrator (LangGraph), approval centre, integration tests
10. Production security, deployment, documentation

## Rules that do not bend

- No invented figures: numbers come from approved records only.
- No automatic payments, tax filings or approval of material entries.
- No client can see another client's data.
- No API keys or passwords in the code.
