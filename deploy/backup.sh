#!/usr/bin/env bash
# Runs ON THE SERVER from cron, nightly:
#   15 2 * * * /opt/onepac/deploy/backup.sh >> /var/log/onepac-backup.log 2>&1
# pg_dump (custom format) -> age encryption -> R2. Retention (30 days) is an R2
# lifecycle rule on the "postgres/" prefix, see README.
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck source=/dev/null
source deploy/backup.env
: "${R2_ACCOUNT_ID:?}" "${BACKUP_R2_BUCKET:?}" "${BACKUP_R2_ACCESS_KEY_ID:?}" "${BACKUP_R2_SECRET_ACCESS_KEY:?}" "${BACKUP_AGE_RECIPIENT:?}"

ts="$(date -u +%Y%m%dT%H%M%SZ)"
workdir="$(mktemp -d)"
trap 'rm -rf "$workdir"' EXIT
file="onepac-$ts.dump.age"

echo "[$ts] dumping"
docker compose exec -T db pg_dump -U onepac -d onepac --format=custom --no-owner \
  | age -r "$BACKUP_AGE_RECIPIENT" > "$workdir/$file"
[[ -s "$workdir/$file" ]] || { echo "empty backup" >&2; exit 1; }

echo "[$ts] uploading $(du -h "$workdir/$file" | cut -f1)"
# aws-cli is pinned to 2.22.x: later versions send checksum headers R2 rejects by default.
docker run --rm -v "$workdir:/backup:ro" \
  -e AWS_ACCESS_KEY_ID="$BACKUP_R2_ACCESS_KEY_ID" \
  -e AWS_SECRET_ACCESS_KEY="$BACKUP_R2_SECRET_ACCESS_KEY" \
  -e AWS_DEFAULT_REGION=auto \
  amazon/aws-cli:2.22.0 s3 cp "/backup/$file" "s3://$BACKUP_R2_BUCKET/postgres/$file" \
  --endpoint-url "https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com" --only-show-errors

if [[ -n "${BACKUP_HEARTBEAT_URL:-}" ]]; then curl -fsS -m 10 "$BACKUP_HEARTBEAT_URL" >/dev/null || true; fi
echo "[$ts] done: postgres/$file"
