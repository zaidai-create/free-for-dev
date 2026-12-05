#!/usr/bin/env bash
# Restores a backup made by scripts/backup.sh into a NEW, empty Supabase project, then proves it:
# every table's row count and fingerprint must match the backup, and every document must arrive.
#
#   TARGET_DATABASE_URL='postgresql://postgres.<new-ref>:<password>@<pooler-host>:5432/postgres' \
#   TARGET_SUPABASE_URL='https://<new-ref>.supabase.co' TARGET_SUPABASE_SECRET_KEY='sb_secret_...' \
#     scripts/restore.sh backups/<folder>
#
# It refuses a project that already has tables in public, so it cannot overwrite live books.
# Needs psql 16.10 or newer and uv. Steps after a restore: docs/backup-and-restore.md.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKUP="${1:?Usage: scripts/restore.sh <backup folder>}"
BACKUP="$(cd "$BACKUP" && pwd)"
: "${TARGET_DATABASE_URL:?Set TARGET_DATABASE_URL to the new project Session pooler connection string}"
psql_dst() { psql "$TARGET_DATABASE_URL" -X -q -v ON_ERROR_STOP=1 "$@"; }

echo "1/5 Checking the backup"
(cd "$BACKUP" && sha256sum --check --quiet SHA256SUMS) || {
  echo "The backup does not match its checksums: a file is missing or damaged." >&2
  exit 1
}

echo "2/5 Checking the target is empty"
tables="$(psql_dst -Atc "select count(*) from pg_tables where schemaname = 'public'")"
if [ "$tables" != "0" ]; then
  echo "The target already has $tables tables in public. Restore only into a new, empty project." >&2
  exit 1
fi

echo "3/5 Loading roles, schema and data (one transaction: all or nothing)"
# replica mode skips triggers and foreign-key checks while loading, so rows that point at each
# other load in any order and the audit triggers do not stamp new times on restored rows.
# GRANT ... ON PARAMETER lines are Supabase's own grants to its platform roles: a new project
# already has them, and the postgres user may not issue them.
roles="$(mktemp)"
grep -v '^GRANT SET ON PARAMETER ' "$BACKUP/roles.sql" >"$roles"
# Empty tables are left out: each is a no-op, and newer Supabase tables we never use (vector and
# analytics buckets) do not let the postgres user write to them. A table with rows stays in, so
# one we cannot write still stops the restore.
data="$(mktemp)"
awk '/^COPY .* FROM stdin;$/ { held = $0; next }
     held != "" { line = held; held = ""; if ($0 == "\\.") next; print line }
     { print }' "$BACKUP/data.sql" >"$data"
psql_dst --single-transaction --output /dev/null \
  --file "$roles" \
  --file "$BACKUP/schema.sql" \
  --command 'SET session_replication_role = replica' \
  --file "$data"
if [ -s "$BACKUP/migrations.tsv" ]; then
  psql_dst <<SQL
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
\copy supabase_migrations.schema_migrations (version, name) from '$BACKUP/migrations.tsv'
SQL
fi
psql_dst -c "notify pgrst, 'reload schema'"

echo "4/5 Comparing every table with the backup"
restored="$(mktemp)"
psql_dst -At -F $'\t' -f "$ROOT/scripts/fingerprint.sql" >"$restored"
if ! diff -u --label backup --label restored "$BACKUP/fingerprint.tsv" "$restored"; then
  echo "The restored data differs from the backup (lines above). Do not use this project." >&2
  exit 1
fi
echo "  $(wc -l <"$BACKUP/fingerprint.tsv") tables match, row for row"

echo "5/5 Uploaded documents"
if [ ! -f "$BACKUP/storage/manifest.json" ]; then
  echo "  This backup has no documents. Uploaded files will show as missing in the app."
elif [ -n "${TARGET_SUPABASE_URL:-}" ] && [ -n "${TARGET_SUPABASE_SECRET_KEY:-}" ]; then
  (cd "$ROOT/apps/api" && uv run --quiet python ../../scripts/storage_files.py restore "$BACKUP/storage")
else
  echo "  SKIPPED: set TARGET_SUPABASE_URL and TARGET_SUPABASE_SECRET_KEY to restore the documents" >&2
  exit 1
fi

echo "Restore complete and checked. Next: docs/backup-and-restore.md, After a restore."
