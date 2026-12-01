#!/usr/bin/env bash
# Restores an encrypted backup into a database container. DESTRUCTIVE for the target DB.
#   deploy/restore.sh <backup-file.dump.age> <age-identity-file> <db|db-staging> --yes-overwrite
# Get the file first, e.g.:
#   docker run --rm -v "$PWD:/out" -e AWS_ACCESS_KEY_ID=… -e AWS_SECRET_ACCESS_KEY=… -e AWS_DEFAULT_REGION=auto \
#     amazon/aws-cli:2.22.0 s3 cp s3://onepac-backups/postgres/<file> /out/ \
#     --endpoint-url https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com
# Tip: restore into db-staging first and check it before touching production.
set -euo pipefail
backup="${1:?backup file}"; identity="${2:?age identity file}"; service="${3:?db or db-staging}"
[[ "${4:-}" == "--yes-overwrite" ]] || { echo "Pass --yes-overwrite to confirm replacing $service" >&2; exit 2; }
[[ "$service" == "db" || "$service" == "db-staging" ]] || { echo "service must be db or db-staging" >&2; exit 2; }
cd "$(dirname "$0")/.."

profiles=(); [[ "$service" == "db-staging" ]] && profiles=(--profile staging)
age -d -i "$identity" "$backup" \
  | docker compose "${profiles[@]}" exec -T "$service" \
      pg_restore -U onepac -d onepac --clean --if-exists --no-owner --single-transaction
echo "Restored $backup into $service"
