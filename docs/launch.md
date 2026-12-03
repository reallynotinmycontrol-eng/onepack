# Launch runbook (module 9)

The steps to take the shop from staging to live on `onepac.shop`. Work top to bottom and tick each box. Commands run on the server in `/opt/onepac` unless noted otherwise. Server setup, deploys, rollback and backups are described in the [README](../README.md).

Launch is done when the shop is live on `onepac.shop` **and** a backup has been restored in a test (step 8).

---

## 0. What we need from OnePac first

- [ ] Hostinger SSH access, with an EU data centre (needed for staging, so it comes first).
- [ ] Final legal texts (Impressum, privacy, terms), plus the business email and phone for the Impressum.
- [ ] VAT status (registered? number?) and the rate.
- [ ] Shipping carrier and rates for CH, EU and the rest of the world, plus any free-shipping threshold.
- [ ] Per-garment prices and the second-side surcharge.
- [ ] Which licensed-brand designs, if any, are actually licensed.
- [ ] Original print-ready artwork, where WordPress only has mock-ups.
- [ ] Staff list and roles (OWNER / PRODUCTION).
- [ ] Accounts in OnePac's name: Stripe (live mode activated, TWINT and PayPal enabled), Resend, Sentry, Plausible, and Cloudflare (DNS + R2).
- [ ] Access to the domain's registrar, to point the nameservers at Cloudflare if that isn't done yet.

Until the content items arrive, the code holds `TODO(onepac): …` placeholders. `pnpm launch:check` lists every one of them.

## 1. Staging review with OnePac

Staging (`staging.onepac.shop`) uses Stripe **test** keys and its own database.

- [ ] Run the migration on staging (step 2, against the staging database) so the review uses real products.
- [ ] Run `pnpm launch:check --target staging --online` (see "Launch check" below); resolve every blocker.
- [ ] Walk through it with OnePac:
  - [ ] Home, shop, garment and theme pages, and a sample of product pages. Prices are CHF including VAT.
  - [ ] Studio: front and back designs, an upload with a low-DPI warning, add to cart.
  - [ ] Cart → checkout with card `4242 4242 4242 4242`, then a TWINT test payment. Check the confirmation email and the `/order/…` page.
  - [ ] Admin: sign in with 2FA, move the order Paid → In print → Shipped → Completed, print the job sheet, download the print files.
  - [ ] Legal pages and footer, on a phone and on a desktop.
  - [ ] A handful of old URLs from Google, e.g. `/product/…` and `/product-category/…`, redirect to the right new page.
- [ ] Get written sign-off (an email is enough). Log it in `docs/decisions.md`.

## 2. Final migration

The migration is idempotent, so the final run refreshes what the staging run created.

- [ ] Freeze changes on the old WooCommerce shop (no new products or edits).
- [ ] On a machine with the read-only Woo key, take a fresh snapshot and run the import against **production**. Follow `scripts/migrate-woo/README.md`.
- [ ] Check the report: **0 unmapped URLs**, unparsed titles reviewed, image count matches.
- [ ] Remove the seed's sample designs (tag `sample`). The launch check blocks until they're gone.
- [ ] Check that licensed designs are hidden: Admin ▸ Designs ▸ filter "Hidden for licensing".
- [ ] Export past orders to the CSV archive. Customer passwords are **not** migrated.

## 3. Production configuration

Production app env (`/opt/onepac/.env.production`, `chmod 600`). Never commit it or paste it anywhere.

- [ ] `STRIPE_SECRET_KEY` = **live** secret key (`sk_live_…`), plus `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.
- [ ] Stripe Dashboard (live) ▸ Developers ▸ Webhooks: add an endpoint `https://onepac.shop/api/stripe/webhook` with event `checkout.session.completed` (plus the others listed in the README). Put its signing secret in `STRIPE_WEBHOOK_SECRET`.
- [ ] Stripe ▸ Payment methods: card, TWINT, PayPal (if kept), Apple Pay and Google Pay are on. Apple Pay needs the `onepac.shop` domain registered in Stripe.
- [ ] Resend: verify the sending domain (SPF/DKIM records in Cloudflare). Set `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_ALERT_EMAIL` and `MAIL_DRIVER=resend`.
- [ ] R2: set `R2_*` and `STORAGE_DRIVER=r2`; the CORS rule includes `https://onepac.shop`.
- [ ] Sentry:
  - Server: `SENTRY_DSN` and `SENTRY_ENVIRONMENT=production`.
  - GitHub repository variable `NEXT_PUBLIC_SENTRY_DSN` (built into the image, so rebuild after setting it).
  - Set an alert rule: email on every new issue.
- [ ] Plausible: add the site `onepac.shop`. The repository variable `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` defaults to `onepac.shop`. The script loads only on that exact hostname, so staging and local runs aren't counted.
- [ ] Admin: invite the owner, open the emailed link, set a password and enrol 2FA. Invite staff the same way, with role `PRODUCTION`:

  ```bash
  docker compose --profile tools run --rm migrate tsx scripts/admin-invite.ts <email> "<name>" OWNER
  ```

- [ ] Settings in admin: VAT rate and registration, second-side surcharge, shipping zones and rates (CH, EU, world, pickup).

### Launch check

Run it on the server against production:

```bash
docker compose --profile tools run --rm migrate tsx scripts/launch-check.ts --online
```

It exits with code 1 while anything blocks launch. It checks:

- env vars: live Stripe keys, Resend, R2, Sentry;
- legal drafts and `TODO(onepac)` left in content;
- an owner with 2FA;
- VAT and shipping settings;
- listings without images or artwork;
- sample designs;
- failed jobs;
- with `--online`: the Stripe account and webhook, the Resend domain, and `/api/health`.

Warnings don't block launch, but read them.

## 4. DNS cutover (Cloudflare)

Do this early in a quiet weekday morning, not on a Friday.

- [ ] A day before: lower the TTL on the current `onepac.shop` records to 5 minutes, if they aren't already proxied.
- [ ] Deploy the commit that's signed off on staging: Actions ▸ **Deploy to production** ▸ that SHA.
- [ ] Check production on the server before DNS points at it:

  ```bash
  curl -sk --resolve onepac.shop:443:127.0.0.1 https://onepac.shop/api/health
  ```

- [ ] Cloudflare DNS: point the `onepac.shop` and `www` A records at the server IP (proxied, orange cloud). SSL/TLS **Full (strict)**.
- [ ] Caddy gets its certificates on the first request. Check `https://onepac.shop` and `https://www.onepac.shop` (the latter redirects to the former).
- [ ] Check that old URLs redirect on the live domain, e.g. a `/product/…` link from Google.
- [ ] Google Search Console: add or verify the domain and submit `https://onepac.shop/sitemap.xml`.
- [ ] Keep the old WordPress host running, but unreachable via DNS, for a week. Then cancel it.

## 5. Live test orders

- [ ] Place one real order with a card and one with TWINT, each for a cheap item. Check:
  - exactly **one** paid order appears in admin per payment;
  - the confirmation email arrives (check spam too);
  - the print files render;
  - the `/order/…` page shows the order.
- [ ] Refund both orders in the Stripe Dashboard and mark them Refunded in admin.
- [ ] Sentry shows no new issues from the test orders. Plausible shows the visits.

## 6. Monitoring

- [ ] An uptime monitor on `https://onepac.shop/api/health`, every 5 minutes, with email alerts. Sentry Uptime, Better Stack or UptimeRobot free tiers all work.
- [ ] The backup heartbeat (`BACKUP_HEARTBEAT_URL` in `deploy/backup.env`) alerts if a nightly backup is missed.
- [ ] Sentry alert emails go to `ADMIN_ALERT_EMAIL` and to Pikfusion.
- [ ] For the first week, check Sentry and the admin board's failed print jobs daily.

## 7. Rollback

- App problem: `deploy/rollback.sh production` switches back to the previous image tag. Migrations are backward compatible, so the old app runs on the new schema.
- Total failure: in Cloudflare, point DNS back at the old WordPress host. That's why it's kept for a week. Orders placed on the new shop in the meantime stay in its database.

## 8. Backups verified by a test restore

Required before calling launch done, then once a month.

- [ ] The nightly cron is installed (README ▸ Backups), and the first backup appears in the `onepac-backups` bucket.
- [ ] On a machine with Docker and `age`, which holds the **private** key that never stays on the server, plus `deploy/backup.env`:

  ```bash
  deploy/verify-backup.sh ~/onepac-backup.key latest
  ```

  This downloads the newest backup and fails if it's older than 36 hours. It decrypts the backup, restores it into a throwaway Postgres container (never the live database) and checks that designs, listings, variants, redirects, admin users, settings and shipping rates hold data. It ends with `Backup check passed: …`.

- [ ] Log the date and result in `docs/decisions.md`. Optionally, rehearse a full restore into `db-staging` (README ▸ Restore from backup).

Note: the container path of `verify-backup.sh` hasn't been run yet, because the build container has no Docker. The same checks passed against a scratch database (`VERIFY_PG_URL`). The first server run is the real test.

## 9. After launch

- [ ] Stop staging:

  ```bash
  docker compose --profile staging stop app-staging db-staging
  ```

  Start it again only for testing.

- [ ] After a week: review the redirect misses (Admin ▸ Redirects, misses list) and add redirects for any real old URLs.
- [ ] Remove the old shop's DNS records and cancel the old host.
