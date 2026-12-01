#!/usr/bin/env bash
# Runs ON THE SERVER (called by GitHub Actions over SSH, or by hand).
#   deploy/deploy.sh production <image-tag>
#   deploy/deploy.sh staging    <image-tag>
# Pulls the images, runs migrations, swaps the app container, waits for it to be
# healthy and rolls back to the previous tag if it isn't.
set -euo pipefail

target="${1:?usage: deploy.sh production|staging <tag>}"
tag="${2:?usage: deploy.sh production|staging <tag>}"
[[ "$tag" =~ ^[0-9a-f]{7,40}$ ]] || { echo "Refusing tag '$tag': expected a git SHA" >&2; exit 2; }

cd "$(dirname "$0")/.."
state_dir=deploy/.state
mkdir -p "$state_dir"

case "$target" in
  production) tag_var=APP_TAG;     app=app;         migrate=migrate;         db=db;         profiles=(--profile tools) ;;
  staging)    tag_var=STAGING_TAG; app=app-staging; migrate=migrate-staging; db=db-staging; profiles=(--profile staging --profile staging-tools) ;;
  *) echo "Unknown target '$target'" >&2; exit 2 ;;
esac

# Both tags must be set so Compose can interpolate every service.
export APP_TAG STAGING_TAG
APP_TAG="$(cat "$state_dir/production.current" 2>/dev/null || echo unset)"
STAGING_TAG="$(cat "$state_dir/staging.current" 2>/dev/null || echo unset)"
previous="$(cat "$state_dir/$target.current" 2>/dev/null || true)"
printf -v "$tag_var" '%s' "$tag"

compose() { docker compose "${profiles[@]}" "$@"; }

echo "==> Deploying $target: ${previous:-<none>} -> $tag"
compose pull "$app" "$migrate"
compose up -d --wait "$db"

echo "==> Migrating"
# Migrations must be backward compatible (expand/contract) so a rollback of the
# app image still works against the migrated schema.
compose run --rm "$migrate"

echo "==> Starting $app"
if ! compose up -d --no-deps --wait --wait-timeout 120 "$app"; then
  echo "!! $app did not become healthy" >&2
  if [[ -n "$previous" ]]; then
    echo "==> Rolling back to $previous" >&2
    printf -v "$tag_var" '%s' "$previous"
    compose up -d --no-deps --wait --wait-timeout 120 "$app" || true
  fi
  exit 1
fi

# Pick up Caddyfile changes uploaded with this deploy (zero-downtime reload).
docker compose up -d caddy
docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile \
  || echo "!! Caddy reload failed; the old proxy config is still active" >&2

if [[ -n "$previous" && "$previous" != "$tag" ]]; then echo "$previous" > "$state_dir/$target.previous"; fi
echo "$tag" > "$state_dir/$target.current"

# Remove dangling layers only; tagged images (incl. the previous release) stay for rollback.
docker image prune -f >/dev/null
echo "==> $target is running $tag"
