# OnePac shop

Custom-coded print-on-demand shop for [OnePac](https://onepac.shop) (Zürich), replacing WordPress/WooCommerce. Includes a 3D Design Studio.

- **Project brief and hard rules:** [`CLAUDE.md`](CLAUDE.md). Read it first.
- **Architecture plan:** `docs/architecture.md` (TODO: export from the architecture artifact into this repo).
- **Decision log:** [`docs/decisions.md`](docs/decisions.md)
- **Launch runbook:** [`docs/launch.md`](docs/launch.md)

Stack: Next.js 16 (App Router) · TypeScript strict · Tailwind 4 · PostgreSQL + Prisma 7 · zod · Vitest · pnpm · Docker Compose + Caddy on a Hostinger VPS, behind Cloudflare.

---

## Local development

Requirements: Node 22+, pnpm 10 (`corepack enable`), PostgreSQL 16+ (local install, or Docker as below).

```bash
pnpm install                 # also runs `prisma generate`
cp .env.example .env         # then fill in DATABASE_URL and AUTH_SECRET (below)
```

In `.env`, set `DATABASE_URL` (e.g. `postgresql://onepac:onepac@localhost:5432/onepac` for the Docker command below) and `AUTH_SECRET` (staff sign-in needs it; generate one with `openssl rand -base64 32`). Everything else can stay empty for local work.

Start a throwaway Postgres if you don't have one:

```bash
docker run -d --name onepac-pg -p 5432:5432 -e POSTGRES_USER=onepac -e POSTGRES_PASSWORD=onepac -e POSTGRES_DB=onepac postgres:17-alpine
```

```bash
pnpm db:migrate              # apply migrations (and create new ones after schema changes)
pnpm db:seed                 # garments, colours, sizes, shipping, settings + 3 themes / 5 sample designs
pnpm dev                     # http://localhost:3000, health check at /api/health
```

Without the service keys, development uses local stand-ins, so the whole shop works offline:

- **Files** (uploads, print files, catalogue images) go to `.data/storage`.
- **Payments** use a fake payment page instead of Stripe. As in production, the order is created only by a signed webhook. To pay a test order, set `STRIPE_WEBHOOK_SECRET=whsec_local_dev_only` in `.env` (any `whsec_…` value), go through checkout, then run `pnpm dev:pay`. The confirmation page then shows the order.
- **Emails** are written to `.data/mail` as files.

First staff account (admin at `/admin`): run this, open the printed link, set a password and scan the QR code with an authenticator app:

```bash
pnpm admin:invite you@example.com "Your Name" OWNER
```

The real catalogue (505 designs) needs the WooCommerce read-only key in `.env`. Then run `pnpm migrate:woo fetch`, `apply` and `images --local` (see [scripts/migrate-woo/README.md](scripts/migrate-woo/README.md)). Without it you get the seed's sample designs.

| Script                     | What it does                                                                                    |
| -------------------------- | ----------------------------------------------------------------------------------------------- |
| `pnpm check`               | typecheck + lint + format check + unit tests. Run before every commit.                          |
| `pnpm test` / `test:watch` | Vitest unit tests                                                                               |
| `pnpm test:e2e`            | Playwright browser + accessibility tests (run `pnpm build` first)                               |
| `pnpm format`              | Prettier (with Tailwind class sorting)                                                          |
| `pnpm db:migrate`          | `prisma migrate dev`                                                                            |
| `pnpm db:deploy`           | `prisma migrate deploy` (CI / production)                                                       |
| `pnpm db:seed`             | idempotent seed; safe to re-run                                                                 |
| `pnpm migrate:woo …`       | WooCommerce migration, see [scripts/migrate-woo/README.md](scripts/migrate-woo/README.md)       |
| `pnpm db:studio`           | Prisma Studio                                                                                   |
| `pnpm launch:check`        | what still blocks launch (`--target staging`, `--online`), see [docs/launch.md](docs/launch.md) |

### Layout

```
prisma/              schema, migrations, seed
src/app/             routes (App Router)
src/lib/             server and shared logic: db, env, money, sku, dpi, settings
src/components/      UI primitives (ui/), layout, product card; see /styleguide
src/content/         all user-facing strings (English now, German later)
e2e/                 Playwright tests
src/generated/       Prisma client (generated, git-ignored)
deploy/              server scripts: deploy, rollback, backup, restore + env templates
.github/workflows/   CI, build → GHCR → staging, manual production deploy
```

Conventions: money is integer Rappen (`4999` = CHF 49.99), VAT is basis points from settings (`810` = 8.1%), lengths are millimetres. Placeholders waiting on OnePac are marked `TODO(onepac): …` (`grep -rn "TODO(onepac)"`).

---

## Environment variables

App variables are listed and explained in [`.env.example`](.env.example) and validated at startup by `src/lib/env.ts`. Secrets live only in `.env` files on your machine or the server, never in git, logs or chat.

| File                            | Where        | Purpose                                                                                                    |
| ------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------- |
| `.env`                          | your machine | local dev (from `.env.example`)                                                                            |
| `/opt/onepac/.env`              | server       | Compose variables: image names, tags, DB passwords, staging basic auth (from `deploy/compose.env.example`) |
| `/opt/onepac/.env.production`   | server       | production app env (from `.env.example`)                                                                   |
| `/opt/onepac/.env.staging`      | server       | staging app env (Stripe **test** keys)                                                                     |
| `/opt/onepac/deploy/backup.env` | server       | backup bucket credentials + age public key (from `deploy/backup.env.example`)                              |

`NEXT_PUBLIC_*` values are baked into the image at build time (set the `NEXT_PUBLIC_SITE_URL` repo variable if it should differ from `https://onepac.shop`).

---

## Deploy

```
push to main ──► CI ──► build app + migrate images ──► GHCR (tag = commit SHA) ──► deploy to staging
Actions ▸ "Deploy to production" ▸ enter a SHA that's on staging ──► deploy to production
```

`deploy/deploy.sh <production|staging> <sha>` runs on the server: pull images → start DB → run migrations → swap the app container → wait for `/api/health` → reload Caddy. If the new app isn't healthy within 120 s it switches back to the previous tag and the workflow fails. The server never builds anything.

Manual rollback (on the server):

```bash
cd /opt/onepac && deploy/rollback.sh production
```

Migrations are **not** rolled back, so write them backward compatible: add columns first, deploy, then drop old ones in a later release.

### GitHub settings

- **Repository secrets:** `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY` (private key of a deploy-only key pair), `DEPLOY_KNOWN_HOSTS` (output of `ssh-keyscan -t ed25519 <host>`). Until `DEPLOY_HOST` is set, pushes to `main` still run CI and publish images but skip the staging deploy.
- **Variables** (optional): `DEPLOY_PATH` (default `/opt/onepac`), `NEXT_PUBLIC_SITE_URL`.
- **Environments:** create `staging` and `production`; give `production` required reviewers.

### First-time server setup (Hostinger KVM 1, Ubuntu LTS)

1. Create a `deploy` user with your SSH key, disable password login, and enable the firewall (`ufw allow OpenSSH 80/tcp 443/tcp 443/udp`).
2. Install Docker Engine + Compose plugin and add `deploy` to the `docker` group. Install `age` (`apt install age`).
3. Add a 2 GB swap file:

   ```bash
   sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile && echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```

4. Log in to GHCR once with a fine-grained token that has `read:packages` only: `docker login ghcr.io -u <github-user>`.
5. `sudo mkdir -p /opt/onepac/deploy && sudo chown -R deploy: /opt/onepac`, then create the four env files from the table above (`chmod 600`).
6. Cloudflare: proxied A records for `onepac.shop`, `www`, `staging` → server IP. SSL/TLS mode **Full (strict)**.
7. Run the **Build and deploy to staging** workflow. For production, run **Deploy to production**. After the first production deploy, load reference data:

   ```bash
   cd /opt/onepac && docker compose --profile tools run --rm migrate prisma db seed
   ```

Staging is under the `staging` profile. Stop it after launch with `docker compose --profile staging stop app-staging db-staging`.

---

## Cloudflare R2 (uploads and catalogue images)

One bucket for site files (`R2_BUCKET`), exposed through a custom domain (`R2_PUBLIC_URL`, e.g. `https://files.onepac.shop`). Backups use a **separate** bucket (see below).

Browsers upload studio images (and staff upload artwork and 3D models) straight to R2 with presigned URLs, and the studio draws R2 images on a canvas and loads the garment's 3D model from R2, so the bucket needs a CORS rule (R2 → bucket → Settings → CORS policy):

```json
[
  {
    "AllowedOrigins": ["https://onepac.shop", "https://staging.onepac.shop", "http://localhost:3000"],
    "AllowedMethods": ["GET", "PUT"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```

The API token for the app needs **Object Read & Write** on this bucket only. Without `R2_*` variables, development and tests store files under `.data/` instead.

## Backups

Nightly encrypted `pg_dump` to a separate R2 bucket, kept 30 days. Hostinger's weekly snapshots come on top.

1. Create an R2 bucket `onepac-backups` and an API token scoped to it (Object Read & Write).
2. Add a lifecycle rule on the bucket: delete objects with prefix `postgres/` after 30 days.
3. Generate a key pair **on your own machine**: `age-keygen -o onepac-backup.key`. Store the key file in the password manager. Put only the public key (`age1…`) in `backup.env`.
4. Add a crontab entry for `deploy`:

   ```
   15 2 * * * /opt/onepac/deploy/backup.sh >> /var/log/onepac-backup.log 2>&1
   ```

   Optionally set `BACKUP_HEARTBEAT_URL` so a missed backup raises an alert.

### Restore from backup

1. Download the backup you want (see the comment at the top of `deploy/restore.sh`) and copy the age private key to the server temporarily.
2. **Rehearse on staging first:**

   ```bash
   cd /opt/onepac && docker compose --profile staging up -d db-staging
   ```

   ```bash
   deploy/restore.sh onepac-<timestamp>.dump.age ~/onepac-backup.key db-staging --yes-overwrite
   ```

3. For production, stop the app, restore, and start it again:

   ```bash
   docker compose stop app
   ```

   ```bash
   deploy/restore.sh onepac-<timestamp>.dump.age ~/onepac-backup.key db --yes-overwrite
   ```

   ```bash
   docker compose up -d app
   ```

4. Delete the private key from the server: `shred -u ~/onepac-backup.key`.

Restores run in a single transaction, so a failed restore leaves the database unchanged.

### Test a backup (monthly, and before launch)

On a machine with Docker, `age`, the private key and `deploy/backup.env`:

```bash
deploy/verify-backup.sh ~/onepac-backup.key latest
```

It fails if the newest backup is older than 36 hours, restores it into a throwaway Postgres container (never the live database) and checks the shop's tables hold data.
