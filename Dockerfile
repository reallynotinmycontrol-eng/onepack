# syntax=docker/dockerfile:1.7
# Built in GitHub Actions only. Never build on the VPS (CLAUDE.md section 3).
#
# Targets:
#   runner   (default) Next.js standalone server, ~200 MB
#   migrate  Prisma CLI + migrations + seed, run once per deploy

ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /app

# ── Dependencies ──────────────────────────────────────────────────────────────
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
# postinstall runs `prisma generate` into src/generated/prisma.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

# ── Build ─────────────────────────────────────────────────────────────────────
FROM deps AS builder
COPY . .
# NEXT_PUBLIC_* values are inlined at build time. One image is promoted from
# staging to production, so these must be the production values.
ARG NEXT_PUBLIC_SITE_URL=https://onepac.shop
# Monitoring (optional; empty = off). The browser tells staging from production by hostname.
ARG NEXT_PUBLIC_SENTRY_DSN=
ARG NEXT_PUBLIC_SENTRY_RELEASE=
ARG NEXT_PUBLIC_PLAUSIBLE_DOMAIN=
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN \
    NEXT_PUBLIC_SENTRY_RELEASE=$NEXT_PUBLIC_SENTRY_RELEASE \
    NEXT_PUBLIC_PLAUSIBLE_DOMAIN=$NEXT_PUBLIC_PLAUSIBLE_DOMAIN
RUN pnpm build

# ── Migrations / seed ─────────────────────────────────────────────────────────
FROM deps AS migrate
ENV NODE_ENV=production PATH=/app/node_modules/.bin:$PATH
COPY tsconfig.json ./
COPY src/lib ./src/lib
COPY src/content ./src/content
COPY scripts/admin-invite.ts scripts/launch-check.ts ./scripts/
USER node
# Seed (reference data only in production): docker compose run --rm migrate prisma db seed
# Invite staff:  docker compose run --rm migrate tsx scripts/admin-invite.ts <email> "<name>" OWNER
# Launch check:  docker compose run --rm migrate tsx scripts/launch-check.ts --online
CMD ["prisma", "migrate", "deploy"]

# ── Runtime ───────────────────────────────────────────────────────────────────
FROM node:${NODE_VERSION}-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
# Fonts for print files (studio text), read by resvg in the print job.
COPY --from=builder --chown=node:node /app/assets/fonts ./assets/fonts
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server.js"]
