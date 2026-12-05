# Backup and restore

How to keep a copy of the firm's books that can be put back, and how to prove it can. The Supabase
Free plan keeps no backup the firm can download, so this is the firm's only copy until the
project moves to a paid plan. Even then, keep this one: it is off Supabase and in the firm's hands.

## What a backup holds

| Part | File | Notes |
| --- | --- | --- |
| Database roles | `roles.sql` | Settings on Supabase's own roles (time limits) |
| Tables, functions, row security | `schema.sql` | Everything in `public` and `private` |
| Every row | `data.sql` | Clients, ledger, documents, approvals, returns, the audit log, sign-ins (passwords as hashes) |
| Migration history | `migrations.tsv` | Empty if migrations were run by hand in the SQL Editor |
| Uploaded documents | `storage/` | The files themselves, with a manifest of sizes and SHA-256 sums |
| Fingerprints | `fingerprint.tsv` | Row count and an md5 of every table, to check a restore |
| Checksums | `SHA256SUMS` | Shows if any file in the backup is damaged or missing |
| Where from, and when | `info.tsv` | Host and time only; never a password |

**Not in a backup, and needed after a restore:**

- The AI key: it is kept in Supabase Vault, encrypted with that project's own key. Enter it again
  in Settings, AI for the agents.
- The project's API keys: a new project has new ones. The app and the agents' service must be
  pointed at them (After a restore, below).
- Authentication settings in the dashboard: sign-ups off, Site URL and redirect URLs.

## Keeping backups safe

A backup is every client's books and every staff member's sign-in. Treat it like the ledger itself.

- Keep it encrypted: an encrypted drive, or a 7-Zip archive with AES-256 and a long password kept
  in the firm's password manager.
- Keep two copies in two places, one of them away from the office.
- Keep 4 weekly and 12 monthly backups; delete older ones.
- Never e-mail it, never put it in a shared folder, never commit it. `backups/` is ignored by git.

## When

- Every week, and on the last working day of each month after the close.
- Before running any migration on the hosted project.
- Restore drill (below): once a month, and after any change to these scripts or to Supabase.

## Make a backup

On a computer with Docker, psql 16.10 or newer, Node with pnpm, and uv (on Windows, inside WSL):

1. Supabase dashboard, the Financey project, **Connect**: copy the **Session pooler** string and put
   the database password in it.
2. **Project Settings, API Keys**: copy the secret key (`sb_secret_…`). It reads every file, so
   type it only into this terminal, never into a chat or a document.
3. From the repository folder:

```bash
export DATABASE_URL='postgresql://postgres.<ref>:<password>@<pooler-host>:5432/postgres'
export SUPABASE_URL='https://<ref>.supabase.co'
export SUPABASE_SECRET_KEY='sb_secret_...'
scripts/backup.sh                     # writes backups/<date>_<time>/
unset DATABASE_URL SUPABASE_SECRET_KEY
```

Without `SUPABASE_URL` and `SUPABASE_SECRET_KEY` the database is backed up but the documents are
not, and the script says so.

## Restore

A restore goes into a **new, empty** Supabase project. The script refuses a project that already
has tables, so it cannot overwrite live books by mistake.

1. Create a new Supabase project, in the same region as the old one.
2. Copy its Session pooler string and its secret key, as above.
3. Run:

```bash
export TARGET_DATABASE_URL='postgresql://postgres.<new-ref>:<password>@<pooler-host>:5432/postgres'
export TARGET_SUPABASE_URL='https://<new-ref>.supabase.co'
export TARGET_SUPABASE_SECRET_KEY='sb_secret_...'
scripts/restore.sh backups/<folder>
```

It stops at the first problem, and loads the database in one transaction, so a failed restore
leaves nothing half done. It:

1. checks every file against `SHA256SUMS`;
2. checks the project is empty;
3. loads roles, schema and data;
4. compares every table's row count and fingerprint with the backup, and stops if any differs;
5. uploads the documents and lists them back to check each arrived with the right size.

### After a restore

1. Point the web app at the new project and deploy again:
   `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
2. Point the agents' service at it: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `FINOPS_PUBLISHABLE_KEY`.
3. In the dashboard, Authentication: turn sign-ups off; set the Site URL and redirect URLs to
   the live site.
4. Sign in as a partner and enter the AI key again (Settings, AI for the agents).
5. Everyone signs in again with their usual password; earlier sessions do not carry over.
6. Check the trial balance of two clients against the last report sent to them.

## Restore drill

`scripts/restore_drill.sh` proves the whole procedure on one computer, without touching the
hosted project. With the local stack running (`pnpm db:start`):

```bash
SEED_PASSWORD=<the demo password> scripts/restore_drill.sh
```

It backs up the local stack, starts a second, empty local stack (like a new Supabase project),
restores into it with `restore.sh`, then signs in as the demo partner on both and checks that
row security shows the same clients, entries and documents. The second stack is deleted at the end.

| Date | Tables | Documents | Sign-in check | Time | Result |
| --- | --- | --- | --- | --- | --- |
| 05/12/2026 | 30 match | 165 restored and checked | 10 clients, 233 entries, 137 documents on both | about 1 minute | Passed |

## If something goes wrong

| Message | Meaning |
| --- | --- |
| `The backup does not match its checksums` | A file was changed or lost after the backup. Use an older backup. |
| `The target already has N tables in public` | Not a new project. Create a new one; never restore over live books. |
| `The restored data differs from the backup` | The lines shown are the tables that differ. Do not use that project; report it. |
| `permission denied for table …` | Supabase added a table the `postgres` user may not write, and the backup has rows in it. Report it with the table name. |
| `files missing or the wrong size after upload` | Run the restore of the documents again: `cd apps/api && uv run python ../../scripts/storage_files.py restore <backup>/storage` |

Two things the restore does on purpose:

- It skips the `GRANT … ON PARAMETER` lines in `roles.sql`. They are Supabase's grants to its own
  roles, which a new project already has.
- It skips tables with no rows in `data.sql`. Some newer Supabase tables (vector and analytics
  buckets) cannot be written by the `postgres` user, and an empty one has nothing to load.
