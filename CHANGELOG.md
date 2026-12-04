# Changelog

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
