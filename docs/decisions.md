# Decisions

New decisions go at the bottom: date, decision, why. Decisions in CLAUDE.md marked **Decided** are not repeated here.

## 2026-12-01: Day-1 scaffold

- **Money is integer Rappen; VAT is integer basis points.** `4999` = CHF 49.99, `810` = 8.1%. No floats anywhere near prices. VAT included in a gross price is `round(gross × bp / (10000 + bp))`.
- **Lengths in millimetres.** Print areas are stored as `widthMm`/`heightMm`; the UI converts to cm.
- **SKUs are derived, not stored on `GarmentVariant`.** A variant is garment × colour × size and has no design, but the SKU includes the design number. `buildSku()` makes it from listing + variant and the SKU is frozen on `OrderItem`. Studio items use `CUSTOM` as the design number (`OP-TSHIRT-CUSTOM-BLACK-M`). Design numbers are zero-padded to 3 digits.
- **`CheckoutAttempt` stores the server-priced snapshot** when the Stripe Checkout Session is created. The webhook builds the `Order` from that snapshot (never from client data or the redirect), and `StripeEvent` makes it idempotent on `event.id`.
- **Hand-written CHECK constraints** in the init migration: a cart line is exactly one of listing / customisation; quantities 1–99; no negative money; redirect status codes limited to 301/302/307/308/410.
- **Prisma 7** with the `prisma-client` generator (output `src/generated/prisma`, git-ignored, generated on `postinstall`) and the `@prisma/adapter-pg` driver adapter. Pool size 10 per process; Postgres `max_connections = 50`.
- **Seed is idempotent and never overwrites admin edits** (prices and settings are only set on create). Sample themes/designs are seeded locally and skipped when `NODE_ENV=production` unless `SEED_SAMPLE_CATALOGUE=true`.
- **Two images per commit:** `onepac-shop` (Next.js standalone, ~420 MB) and `onepac-shop-migrate` (Prisma CLI + migrations + seed). The runtime image stays small and migrations run as a one-off container before the app is swapped.
- **One image is promoted from staging to production.** `NEXT_PUBLIC_*` values are inlined at build time, so the image is built with production values. Staging therefore emits `onepac.shop` canonical URLs, which is harmless because staging is behind basic auth and sends `X-Robots-Tag: noindex`. Hosted Stripe Checkout means the publishable key is not needed in the browser for v1.
- **Deploy flow:** push to `main` → CI → build + push both images (tag = full commit SHA) → deploy to staging. Production is a manual `Deploy to production` workflow run with a SHA that is already on staging. Protect the `production` GitHub environment with required reviewers.
- **`deploy/deploy.sh` rolls back automatically** if the new app container isn't healthy within 120 s, and records `current`/`previous` tags in `deploy/.state/` for `deploy/rollback.sh`. **Consequence:** migrations must be backward compatible (expand, deploy, then contract in a later release), because rollback does not undo them.
- **Plain `ssh`/`scp` in Actions**, not a third-party SSH action, to keep secrets away from extra supply-chain dependencies. Host key pinned via `DEPLOY_KNOWN_HOSTS`.
- **Backups are encrypted with `age`** to a public key; the private key lives off the server (password manager). Upload with a pinned `amazon/aws-cli:2.22.0` container (later versions send checksum headers R2 rejects by default). 30-day retention is an R2 lifecycle rule on `postgres/`, so the script never needs delete rights.
- **Staging gets a small memory budget** (app 640 MB, DB 384 MB). With production (1.5 GB + 1 GB) and Caddy that is ~3.7 GB on a 4 GB box plus 2 GB swap. Fine during the build; stop staging after launch as planned.
- **Caddy terminates TLS behind Cloudflare** (SSL mode _Full (strict)_), trusts Cloudflare's IP ranges and reads `CF-Connecting-IP`. The Stripe webhook path on staging bypasses basic auth.
- **Postgres 17** (alpine) in Compose.

## 2026-12-01: Build module by module

- **Replaced the 20-day schedule with a module-by-module plan** (CLAUDE.md section 11). Each module has a "done when" list and the OnePac input it needs, and is finished, tested and on staging before the next one starts. Tests are written inside each module instead of in a separate QA phase. Why: the agency asked to drop day-based scheduling, and several modules depend on client input whose arrival date is unknown.
- **The staging deploy skips itself while the `DEPLOY_HOST` secret is unset**, so `main` stays green before the server exists. The check reads repository secrets, so keep the `DEPLOY_*` secrets at repository level, not only on the environment.
