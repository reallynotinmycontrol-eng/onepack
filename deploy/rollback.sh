#!/usr/bin/env bash
# Runs ON THE SERVER. Switches the app back to the previously deployed image tag.
#   deploy/rollback.sh production|staging
# Does not roll back database migrations (they are written to be backward compatible).
set -euo pipefail
target="${1:?usage: rollback.sh production|staging}"
cd "$(dirname "$0")/.."
previous="$(cat "deploy/.state/$target.previous" 2>/dev/null || true)"
[[ -n "$previous" ]] || { echo "No previous tag recorded for $target" >&2; exit 1; }
current="$(cat "deploy/.state/$target.current")"

export APP_TAG STAGING_TAG
APP_TAG="$(cat deploy/.state/production.current 2>/dev/null || echo unset)"
STAGING_TAG="$(cat deploy/.state/staging.current 2>/dev/null || echo unset)"
case "$target" in
  production) APP_TAG="$previous"; app=app; profiles=() ;;
  staging)    STAGING_TAG="$previous"; app=app-staging; profiles=(--profile staging) ;;
  *) echo "Unknown target '$target'" >&2; exit 2 ;;
esac

echo "==> Rolling $target back: $current -> $previous"
docker compose "${profiles[@]}" up -d --no-deps --wait --wait-timeout 120 "$app"
echo "$previous" > "deploy/.state/$target.current"
echo "$current" > "deploy/.state/$target.previous"
echo "==> $target is running $previous"
