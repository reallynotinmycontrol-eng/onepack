#!/usr/bin/env bash
# Run the standalone build exactly as the Docker image does (used by Playwright).
#   scripts/start-standalone.sh [port]
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -f .next/standalone/server.js ]] || { echo "Run pnpm build first" >&2; exit 1; }
rm -rf .next/standalone/public .next/standalone/.next/static
cp -r public .next/standalone/public
cp -r .next/static .next/standalone/.next/static
rm -rf .next/standalone/assets && mkdir -p .next/standalone/assets && cp -r assets/fonts .next/standalone/assets/fonts
PORT="${1:-3000}" HOSTNAME=127.0.0.1 exec node .next/standalone/server.js
