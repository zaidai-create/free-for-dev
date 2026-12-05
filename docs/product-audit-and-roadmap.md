# Financey: audit, gap analysis and roadmap

Audited 05/12/2026 against the "Product Enhancement & Engineering Brief". The audit covers:

- the code in `apps/web` (Next.js), `apps/api` (FastAPI agents and worker) and `supabase/`
  (8 migrations, 154 pgTAP checks);
- the live app at financeywork.ample.run and the hosted Supabase project.

Rule followed: improve what exists, build only what is missing, and never break what works.

Status key:

- **Done**: built and covered by tests.
- **Partial**: the base exists and needs finishing.
- **Missing**: not built.
- **Blocked**: needs an account or decision from the owner.

## 1. What exists today

### Product features

| Brief item | Status | What is there |
| --- | --- | --- |
| WhatsApp and email document intake | Missing / Blocked | Upload in the browser only. Needs a WhatsApp Business (Meta) account and an inbound e-mail service. |
| AI-assisted bookkeeping | Done | Document Intelligence reads, Bookkeeping drafts a balanced entry, a person approves, the database posts it. |
| AI-assisted reconciliation | Done | Bank lines are matched to entries and invoices; exceptions and possible duplicate lines are listed. |
| Automated month-end closing | Partial | Open → In review → Closed per client and month. The checklist shows what blocks closing; reports and audit agents run. Accruals and depreciation are not automatic. |
| AI CFO with evidence | Done | Answers come from posted entries, with the entries and documents listed as sources. AI wording never brings in its own numbers. |
| Client portal and multi-company | Done | A firm manages many client companies. Client users see only their own company, enforced by the database. |
| Tax compliance calendar | Partial | `compliance_deadlines` exists and shows on Today and Tax. There is no calendar view, no standard deadlines and no "done" action. |
| AI audit assistant | Done | Audit Evidence lists entries without a document or approval, and possible duplicate documents. |
| Budget vs actual | Missing | |
| Cash-flow forecasting | Done | 13 weeks from receivables, payables and recurring items, with the rules shown. |
| Duplicate detection | Done | Same file (hash), same bank line, same vendor invoice number. |
| Anomaly detection | Missing | No checks on unusual amounts, new vendors or round sums. |

### UI and UX

| Brief item | Status | Notes |
| --- | --- | --- |
| Minimalist interface, clear navigation | Done | Grouped sidebar; phone menu tested at 390 px. |
| Customizable dashboards | Missing | Fixed Overview and Today. |
| Command-K search | Partial | Searches pages and clients only, not documents, entries or returns. |
| Contextual AI assistant | Missing | The CFO page only. |
| Advanced financial tables | Partial | Clear tables, but no sorting, filtering or CSV export. |
| Responsive layouts | Done | Tested at 390 × 844 and 1440 × 900, with no sideways scrolling. |
| Animations | Done | Short, eased, and respect reduced motion. |
| Dark and light mode | Done | Toggle in the top bar, set before paint. |
| Loading, error and empty states | Done | Skeletons, an error page with Retry, and empty states with one action. |

### AI agents

| Agent | Status |
| --- | --- |
| CFO Intelligence | Done |
| Bookkeeping | Done |
| Document Intelligence | Done |
| Bank Reconciliation | Done |
| Tax Preparation (workpapers) and Tax Returns | Done |
| Audit Evidence | Done |
| Payables and Receivables, Financial Reporting | Done (beyond the brief) |
| Compliance monitoring | Missing |

What is already in place across all agents:

- Each agent works on one client's task.
- Every step is logged in `agent_events`, which cannot be edited.
- Results name their source documents and entries.
- Anything that changes the books waits in Approvals.
- The AI provider can be Claude, Gemini, Groq or OpenRouter, or Sandbox.

### Accounting integrity

| Brief item | Status | Where |
| --- | --- | --- |
| Double-entry validation | Done | The database refuses to post unless there are at least two lines, debits equal credits, and each line is either a debit or a credit. |
| Trial balance | Missing | The balance sheet check exists; there is no trial balance report. |
| General ledger | Missing | Entries can be listed; there is no account view with running balances. |
| Chart of accounts | Partial | Per-client `accounts` table; no screen. |
| Period locking | Done | No posting into a closed month; reopening needs a partner and a reason. |
| Reversal entries | Partial | `reverse_journal_entry` exists in the database with a required reason; there is no button. |
| Tax calculation validation | Done | 48 hand-checked unit tests for TY2026. |
| Audit trail | Done | `audit_log` and `agent_events` are append-only. |
| Document-to-transaction traceability | Done | Entries keep `source_document_id`; invoices and bank matches link their documents. |

### Engineering

| Brief item | Status | Notes |
| --- | --- | --- |
| Multi-tenant security | Partial | One firm per Supabase project, with client-level row security. For several firms, the safe step now is one project per firm. Shared multi-firm tables are a later, larger change. |
| Role-based permissions | Done | Partner, staff and client roles; accountant and reviewer per client; enforced in SQL. |
| Encryption | Done | In transit and at rest (Supabase); the AI key is in Vault; no IRIS passwords or full CNICs are stored. |
| AI usage monitoring | Done | Calls, failures and tokens per provider, model, step and agent, for partners (Settings, AI use). Built 05/12/2026. |
| Model routing | Done | With the model on `auto`, light steps use a cheaper model of the same provider. Built 05/12/2026. |
| Background jobs, retry, failures | Done | A queue with claims, retries with backoff, a failed state and a manual Retry button. |
| Hosting the background jobs | Blocked | The Ample Free plan has no room for a Python server. |
| API integrations | Partial | The agents' API uses Supabase JWTs. ERPNext, FBR e-invoicing, WhatsApp and e-mail are not connected. |
| Automated accounting tests | Done | 203 pgTAP, 102 unit, 84 Python and 42 browser tests. |
| Backup and recovery | Done | `scripts/backup.sh` and `scripts/restore.sh`, with a restore drill that passed on 05/12/2026; runbook in [backup-and-restore.md](backup-and-restore.md). Supabase Free keeps no backups the firm can download, so the firm runs these itself. |

## 2. Gaps, in priority order

Reliability and financial accuracy come first, then the CA firm's recurring work, then polish.
Work that needs the owner's accounts comes last.

| # | Gap | Why first | Size |
| --- | --- | --- | --- |
| 1 | **Ledger**: trial balance, general ledger with running balances and source links, chart of accounts, and a Reverse button. **Built 05/12/2026.** | Core accounting reports; uses only what the database already enforces | Medium |
| 2 | **Compliance calendar and monitoring**: calendar view, standard Pakistan deadlines per client, mark done, overdue alerts. **Built 05/12/2026.** | Every client, every month; the base table already exists | Medium |
| 3 | **Anomaly checks** in Audit Evidence: unusual amount for a vendor, first payment to a new vendor, round sums, weekend postings. **Built 05/12/2026** (Sunday dates, and the same amount paid twice in a week). | Catches errors and fraud early; rule-based, so no AI guessing | Small |
| 4 | **Budget vs actual** per client, month and account. **Built 05/12/2026.** | Asked for; uses the posted ledger | Medium |
| 5 | **AI usage monitoring and model routing**: requests and tokens per provider, model and agent; a cheaper model for simple steps. **Built 05/12/2026.** | Free tiers allow few requests a day; cost control | Medium |
| 6 | **Backup and restore**: a dump script, a restore drill on the local stack, and a runbook. **Built 05/12/2026** ([backup-and-restore.md](backup-and-restore.md)). | Recovery must be proven, not assumed | Small |
| 7 | Command-K across clients, documents, entries and returns; sort, filter and CSV on tables | Speed for daily users | Medium |
| 8 | Contextual assistant: ask the CFO agent about the page you are on | Asked for; reuses the CFO agent | Medium |
| 9 | Automated month-end entries: accrual and depreciation drafts for approval | Needs the fixed-asset register first | Large |
| 10 | Customizable dashboard tiles | Polish | Medium |
| 11 | E-mail intake (one address per client) | Needs an inbound e-mail service account | Medium, blocked |
| 12 | WhatsApp intake | Needs a WhatsApp Business account and a Meta-verified number | Medium, blocked |
| 13 | ERPNext ledger sync and FBR e-invoicing through a licensed integrator | Needs the client's ERPNext and an integrator contract | Large, blocked |
| 14 | Several firms in one project (firm id on every table) | Only when selling to many firms; one project per firm until then | Large |

Items 1 to 6 are built in this round, in that order, each with tests. Items 11 to 13 are not built
until the accounts exist and can be tested: an integration is never called working before it has
run end to end.
