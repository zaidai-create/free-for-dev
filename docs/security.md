# Security in Financey

What protects a CA firm's data, and what each firm still has to do. Written for partners and for
anyone checking Financey before signing up.

## What Financey never stores

| Never stored | Why |
|---|---|
| IRIS passwords, PINs or e-mail codes | Returns are filed from the firm's own IRIS practitioner login. A leaked IRIS password lets anyone file, change or withdraw a person's return; keeping none means there is none to leak. |
| Full CNIC numbers on tax returns | Only `12345-•••••••-1` is kept. The full number is typed once to make the masked form and is not saved or logged. The database rejects a full CNIC even if someone tries. |
| The taxpayer's IRIS login | The IRIS Filer skill works in the CA's own Chrome after the CA has signed in. It never types a user name, password, OTP or PIN. |
| Bank or card details | Tax is paid through the bank, against a payment slip made in IRIS. |
| API keys in the code | Keys are set as server settings on the host, never in the repository. |
| The AI provider's key in a table or the browser | A partner pastes it once in Settings. It is checked with the provider, then kept encrypted in Supabase Vault. The table holds only the vault entry's id and the last four characters. Only the agent worker can read it back. The audit log records that it changed, never the key. |

## Who can see what

- Each client's data is walled off **inside the database** (row-level security), not just hidden on
  screen. A person not on a client's team gets "not found", even with the exact address.
- Client users see only their own company, and cannot change figures.
- Tested automatically on every change: 154 database checks, including a client user of one company
  trying to read or confirm another's tax return, and staff trying to read or set the AI key.

Tip: add each individual taxpayer as **their own client**. Everyone on a client's team can see its
returns, so a director's personal return filed under the company would be visible to the company's
users.

## Taxpayer's papers

- Kept in private storage under the client's own folder; only that client's team (and the client's
  own users) can open them, through links that expire after 10 minutes.
- PDFs and photos only, at most 20 MB per upload. The same file cannot be added twice to a return.
- Papers are added and removed only while the return is a draft, and only by the firm's staff for
  removal; removing one hides it rather than deleting the record. Each fill from papers is in the Activity Log.
- A paper's text is only searched for amounts next to known labels. Nothing in a paper is treated as
  an instruction, and the "In IRIS" column is never filled from a paper.

## The IRIS fill plan and the IRIS Filer skill

- The plan is a file a staff member downloads for one return, only after a reviewer approved it and
  the taxpayer confirmed it. Client users cannot download it.
- It holds the name, the masked CNIC, the tax year and the amounts. No full CNIC, address, phone,
  bank account or login.
- The skill types amounts only, asks before changing anything IRIS already shows, treats page text
  as data, and stops before Submit, the PIN/OTP, any declaration and any payment.

## Nothing important happens on one person's say-so

| Action | Rule, enforced by the database |
|---|---|
| Post a journal entry | A reviewer or partner approves it |
| Close a month | Only the reviewer or a partner, and only with nothing left open |
| Reopen a month | Only a partner, with a written reason |
| Approve a tax return | The reviewer or a partner. A reviewer cannot approve a return they sent for review themselves |
| File a tax return | Only after a reviewer approved **and** the taxpayer confirmed. The person who files enters FBR's reference |
| Change a return after approval | Not possible. A reviewer can pull it back to draft, which clears the approval and the taxpayer's confirmation |
| Change a filed return | Not possible, not even for a partner |

Financey never presses Submit in IRIS, never pays tax and never files on its own.

## Every change is recorded

The Activity Log records who did what and when: approvals, closes, reopenings with reasons, each step
of a tax return, and how the taxpayer confirmed. The log cannot be edited or deleted, by anyone.

## In the browser

- HTTPS only (`Strict-Transport-Security`), and pages are never cached by the browser or a proxy.
- The app cannot be shown inside another site (`X-Frame-Options: DENY`, `frame-ancestors 'none'`).
- Forms only post back to Financey (`form-action 'self'`).
- Sign-in uses Supabase Auth. Wrong passwords get one message that does not reveal whether the
  e-mail exists.
- Dependencies are checked with `pnpm audit`; there were no known vulnerabilities on 04/12/2026
  after moving to Next.js 16.4.5.

## The AI provider and the agent service

- **Who can set the key.** Only a partner can set or remove the AI key. Staff see which provider
  and model are used; client users see nothing about it.
- **Free tiers and client data.** Free AI tiers (for example Gemini's) can use what is sent to
  improve the provider's products. Use a free key with demo data only. For real client papers, use
  a paid key under terms that keep data private.
- **What the AI's output may do.** It is never trusted on its own. Amounts must parse, totals must
  add up, accounts must exist, and a person approves before anything reaches the books.
- **Waking the worker.** The web app wakes the agent worker with a long random token
  (`AGENT_DRAIN_TOKEN` on the web app, `DRAIN_TOKEN` on the worker). Without the right token the
  route answers "not found". Waking it only processes work the database has already accepted.

## What the firm should do

1. **Turn off public sign-up** in Supabase (Authentication → Sign In / Providers → "Allow new users
   to sign up" off). Partners add people; strangers cannot create accounts.
2. **Rotate the Supabase secret key** if it was ever pasted into a chat, an e-mail or a document,
   then update it on the host.
3. Give each person their own login. Never share the partner login.
4. Remove people from a client's team when they stop working on it, and deactivate leavers on the
   Settings page the same day.
5. Use strong passwords (at least 12 characters). Financey's demo passwords are for the demo only.

## Known limits

- There is no two-step sign-in (authenticator app) yet. Supabase supports it; turning it on is the
  next security step we recommend.
- A forgotten password is reset by a partner; there is no self-service reset.
- Scripts are not restricted by the Content-Security-Policy, because Next.js puts its start-up code
  inline. Moving to a nonce-based policy is planned.
