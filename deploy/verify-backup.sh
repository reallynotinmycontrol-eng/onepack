#!/usr/bin/env bash
# Proves a backup can be restored: downloads it, decrypts it, restores it into a THROWAWAY
# Postgres (never the live database) and checks what's inside. Run monthly and before launch.
#
#   deploy/verify-backup.sh <age-identity-file> [latest | <file.dump.age>]
#
# Needs docker and age. The age private key is kept off the server, so run this on a
# laptop with the R2 backup credentials in deploy/backup.env, or copy the key to the server
# for the run and delete it afterwards. Uses ~512 MB of memory while it runs.
#
# VERIFY_PG_URL=postgresql://… restores into that (empty, scratch) database instead of a
# container, e.g. where docker isn't available. It is wiped first.
set -euo pipefail
identity="${1:?age identity file (the private key, AGE-SECRET-KEY-…)}"
which="${2:-latest}"
max_age_hours="${MAX_BACKUP_AGE_HOURS:-36}"
cd "$(dirname "$0")/.."

workdir="$(mktemp -d)"
container=""
cleanup() {
  [[ -n "$container" ]] && docker rm -f "$container" >/dev/null 2>&1 || true
  rm -rf "$workdir"
}
trap cleanup EXIT

aws() {
  docker run --rm -v "$workdir:/work" \
    -e AWS_ACCESS_KEY_ID="$BACKUP_R2_ACCESS_KEY_ID" \
    -e AWS_SECRET_ACCESS_KEY="$BACKUP_R2_SECRET_ACCESS_KEY" \
    -e AWS_DEFAULT_REGION=auto \
    amazon/aws-cli:2.22.0 "$@" --endpoint-url "https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com"
}

# 1. Get the backup file.
if [[ -f "$which" ]]; then
  file="$which"
else
  # shellcheck source=/dev/null
  source deploy/backup.env
  : "${R2_ACCOUNT_ID:?}" "${BACKUP_R2_BUCKET:?}" "${BACKUP_R2_ACCESS_KEY_ID:?}" "${BACKUP_R2_SECRET_ACCESS_KEY:?}"
  name="$which"
  if [[ "$name" == "latest" ]]; then
    name="$(aws s3 ls "s3://$BACKUP_R2_BUCKET/postgres/" | awk '{print $4}' | grep '^onepac-.*\.dump\.age$' | sort | tail -1)"
    [[ -n "$name" ]] || { echo "No backups found in s3://$BACKUP_R2_BUCKET/postgres/" >&2; exit 1; }
  fi
  echo "Downloading $name"
  aws s3 cp "s3://$BACKUP_R2_BUCKET/postgres/$name" "/work/$name" --only-show-errors
  file="$workdir/$name"
fi

# 2. How old is it? (onepac-YYYYMMDDTHHMMSSZ.dump.age)
stamp="$(basename "$file" | sed -nE 's/^onepac-([0-9]{8})T([0-9]{2})([0-9]{2})([0-9]{2})Z\.dump\.age$/\1 \2:\3:\4/p')"
if [[ -n "$stamp" ]]; then
  age_hours=$(( ( $(date -u +%s) - $(date -u -d "$stamp" +%s) ) / 3600 ))
  echo "Backup taken $stamp UTC ($age_hours hours ago)"
  if (( age_hours > max_age_hours )); then
    echo "FAIL: the newest backup is older than $max_age_hours hours: is the nightly cron running?" >&2
    exit 1
  fi
fi

# 3. Decrypt.
age -d -i "$identity" -o "$workdir/backup.dump" "$file"
echo "Decrypted: $(du -h "$workdir/backup.dump" | cut -f1)"

# 4. Restore into a throwaway database.
if [[ -n "${VERIFY_PG_URL:-}" ]]; then
  export PGOPTIONS="-c client_min_messages=warning"
  psql_() { psql "$VERIFY_PG_URL" -v ON_ERROR_STOP=1 -qtAX "$@"; }
  psql_ -c "DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS pgboss CASCADE; CREATE SCHEMA public;"
  pg_restore -d "$VERIFY_PG_URL" --no-owner --no-acl --exit-on-error "$workdir/backup.dump"
else
  container="onepac-verify-$(date +%s)"
  docker run -d --name "$container" --memory 512m -e POSTGRES_USER=onepac -e POSTGRES_DB=onepac \
    -e POSTGRES_PASSWORD=verify-only -v "$workdir/backup.dump:/backup.dump:ro" postgres:17-alpine >/dev/null
  for _ in $(seq 1 60); do docker exec "$container" pg_isready -U onepac -d onepac >/dev/null 2>&1 && break; sleep 1; done
  sleep 2 # first start runs initdb, then restarts
  for _ in $(seq 1 30); do docker exec "$container" pg_isready -U onepac -d onepac >/dev/null 2>&1 && break; sleep 1; done
  docker exec "$container" pg_restore -U onepac -d onepac --no-owner --exit-on-error /backup.dump
  psql_() { docker exec -i "$container" psql -U onepac -d onepac -v ON_ERROR_STOP=1 -qtAX "$@"; }
fi
echo "Restored."

# 5. Is the shop's data really there?
fail=0
count() { psql_ -c "SELECT count(*) FROM \"$1\""; }
for table in Design Listing Garment GarmentVariant Redirect AdminUser Setting ShippingRate; do
  n="$(count "$table")"
  printf '  %-15s %s\n' "$table" "$n"
  if [[ "$n" == "0" ]]; then echo "FAIL: $table is empty" >&2; fail=1; fi
done
for table in Order OrderItem Customisation Upload AuditLog; do
  printf '  %-15s %s\n' "$table" "$(count "$table")"
done
latest="$(psql_ -c 'SELECT coalesce(max("createdAt")::text, '"'"'none'"'"') FROM "Order"')"
echo "  latest order:   $latest"
migrations="$(psql_ -c "SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL")"
echo "  migrations:     $migrations applied"
[[ "$migrations" -gt 0 ]] || { echo "FAIL: no migrations recorded" >&2; fail=1; }

if (( fail )); then echo "Backup check FAILED" >&2; exit 1; fi
echo "Backup check passed: $(basename "$file") restores and holds the shop's data."
