# Changelog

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
