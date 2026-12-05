#!/usr/bin/env bash
# Backs up a Financey Supabase project to a folder: database roles, schema and data, the migration
# history, the uploaded documents, and a fingerprint of every table so a restore can be checked.
#
#   DATABASE_URL='postgresql://postgres.<ref>:<password>@<pooler-host>:5432/postgres' \
#   SUPABASE_URL='https://<ref>.supabase.co' SUPABASE_SECRET_KEY='sb_secret_...' \
#     scripts/backup.sh [folder]
#
# DATABASE_URL is the Session pooler string from the Supabase dashboard (Connect). Without
# SUPABASE_URL and SUPABASE_SECRET_KEY the documents are not backed up, and the script says so.
# Needs Docker (the Supabase CLI runs a pg_dump that matches the server), psql 16.10 or newer and
# uv. The default folder is backups/<date>_<time>, which git ignores. A backup holds every
# client's books: keep it encrypted and off this machine (docs/backup-and-restore.md).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
: "${DATABASE_URL:?Set DATABASE_URL to the Session pooler connection string}"
OUT="${1:-$ROOT/backups/$(TZ=Asia/Karachi date +%Y-%m-%d_%H%M)}"
if [ -d "$OUT" ] && [ -n "$(ls -A "$OUT")" ]; then
  echo "$OUT is not empty. Choose a new folder." >&2
  exit 1
fi
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"
LOG="$OUT/dump.log"
trap 'echo "Backup failed. Last lines of $LOG:" >&2; tail -n 20 "$LOG" >&2' ERR

psql_src() { psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 "$@"; }
cd "$ROOT"

echo "1/4 Database: roles, schema, data"
# pg_dump warns about tables whose foreign keys form a loop; the restore turns those checks off
# while loading (session_replication_role = replica), so the warnings go to the log only.
pnpm exec supabase db dump --db-url "$DATABASE_URL" -f "$OUT/roles.sql" --role-only >>"$LOG" 2>&1
pnpm exec supabase db dump --db-url "$DATABASE_URL" -f "$OUT/schema.sql" >>"$LOG" 2>&1
pnpm exec supabase db dump --db-url "$DATABASE_URL" -f "$OUT/data.sql" --use-copy --data-only >>"$LOG" 2>&1

echo "2/4 Migration history"
if [ "$(psql_src -Atc "select to_regclass('supabase_migrations.schema_migrations') is not null")" = "t" ]; then
  psql_src -c "\copy (select version, name from supabase_migrations.schema_migrations order by version) to '$OUT/migrations.tsv'"
  echo "  $(wc -l <"$OUT/migrations.tsv") migrations recorded"
else
  : >"$OUT/migrations.tsv"
  echo "  none recorded in this project (migrations were run by hand)"
fi

echo "3/4 Table fingerprints"
psql_src -At -F $'\t' -f "$ROOT/scripts/fingerprint.sql" >"$OUT/fingerprint.tsv"
echo "  $(wc -l <"$OUT/fingerprint.tsv") tables"

echo "4/4 Uploaded documents"
if [ -n "${SUPABASE_URL:-}" ] && [ -n "${SUPABASE_SECRET_KEY:-}" ]; then
  (cd apps/api && uv run --quiet python ../../scripts/storage_files.py backup "$OUT/storage")
else
  echo "  SKIPPED: set SUPABASE_URL and SUPABASE_SECRET_KEY to back up the documents too"
fi

# The password never reaches the folder: only the host and database name are written down.
{
  echo "created_at	$(TZ=Asia/Karachi date '+%d/%m/%Y %H:%M') Asia/Karachi"
  echo "source	$(sed -E 's#^[a-z]+://[^@]*@##; s#\?.*$##' <<<"$DATABASE_URL")"
  echo "documents	$([ -f "$OUT/storage/manifest.json" ] && echo included || echo 'not included')"
} >"$OUT/info.tsv"
(cd "$OUT" && find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum >SHA256SUMS)

trap - ERR
echo "Backup written to $OUT ($(du -sh "$OUT" | cut -f1))"
