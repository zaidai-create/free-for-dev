#!/usr/bin/env bash
# Restore drill: proves a backup can be restored, on this machine, without touching the hosted project.
#
#   pnpm db:start && scripts/restore_drill.sh
#
# 1. Backs up the local stack with scripts/backup.sh (database and documents).
# 2. Starts a second, empty local stack ("finops_drill", ports 544xx), which is what a new Supabase
#    project looks like: auth and storage set up, nothing of ours.
# 3. Restores into it with scripts/restore.sh, which checks every table and document.
# 4. If SEED_PASSWORD is set, signs in as the demo partner on both stacks and compares what row
#    security lets them see, which proves logins, permissions and the API work after a restore.
# The second stack and the backup are deleted at the end, pass or fail.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
DRILL="$(mktemp -d)"
EXCLUDE="studio,logflare,vector,supavisor,imgproxy,realtime,edge-runtime,mailpit,postgres-meta"
sb() { pnpm exec supabase "$@"; }
cleanup() {
  echo "Removing the drill stack"
  sb --workdir "$DRILL" stop --no-backup >/dev/null 2>&1 || true
  rm -rf "$DRILL"
}
trap cleanup EXIT

env_of() { sb --workdir "$1" status -o env 2>/dev/null; }
val() { sed -n "s/^$2=\"\{0,1\}\([^\"]*\)\"\{0,1\}$/\1/p" <<<"$1"; }

SRC="$(env_of "$ROOT")" || { echo "Start the local stack first: pnpm db:start" >&2; exit 1; }

echo "== Back up the local stack"
DATABASE_URL="$(val "$SRC" DB_URL)" SUPABASE_URL="$(val "$SRC" API_URL)" SUPABASE_SECRET_KEY="$(val "$SRC" SECRET_KEY)" \
  scripts/backup.sh "$DRILL/backup"

echo "== Start an empty second stack"
mkdir -p "$DRILL/supabase"
sed -E 's/^project_id = .*/project_id = "finops_drill"/; s/\b543([0-9]{2})\b/544\1/g; s/\b8083\b/8183/' \
  supabase/config.toml >"$DRILL/supabase/config.toml"
sb --workdir "$DRILL" start -x "$EXCLUDE" >"$DRILL/start.log" 2>&1 || { tail -n 20 "$DRILL/start.log" >&2; exit 1; }
DST="$(env_of "$DRILL")"

echo "== Restore into it"
TARGET_DATABASE_URL="$(val "$DST" DB_URL)" TARGET_SUPABASE_URL="$(val "$DST" API_URL)" \
  TARGET_SUPABASE_SECRET_KEY="$(val "$DST" SECRET_KEY)" scripts/restore.sh "$DRILL/backup"

if [ -n "${SEED_PASSWORD:-}" ]; then
  echo "== Sign in on both stacks and compare what the partner sees"
  seen() { # api_url publishable_key -> "clients=N entries=N documents=N"
    local token
    token="$(curl -sf "$1/auth/v1/token?grant_type=password" -H "apikey: $2" -H 'content-type: application/json' \
      -d "{\"email\":\"ayesha.siddiqui@demo-firm.test\",\"password\":\"$SEED_PASSWORD\"}" |
      python3 -c 'import json,sys; print(json.load(sys.stdin)["access_token"])')"
    for table in clients journal_entries documents; do
      printf '%s=%s ' "$table" "$(curl -sf -o /dev/null -D - "$1/rest/v1/$table?select=id" \
        -H "apikey: $2" -H "Authorization: Bearer $token" -H 'Prefer: count=exact' -H 'Range: 0-0' |
        tr -d '\r' | sed -n 's#^content-range: .*/##Ip')"
    done
  }
  before="$(seen "$(val "$SRC" API_URL)" "$(val "$SRC" PUBLISHABLE_KEY)")"
  after="$(seen "$(val "$DST" API_URL)" "$(val "$DST" PUBLISHABLE_KEY)")"
  echo "  local:    $before"
  echo "  restored: $after"
  [ "$before" = "$after" ] || { echo "The partner sees different data after the restore." >&2; exit 1; }
fi

echo "== Restore drill passed"
