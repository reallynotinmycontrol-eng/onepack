# OnePac shop: project brief

Read this file first in every session. It holds the decisions already made with the client. Don't change a decision marked **Decided** without asking.

Full architecture plan (source of truth): `docs/architecture.md`. It's exported from https://claude.ai/artifact/V5C1AN3a4UZM6JuV61kCdK.

---

## 1. What this is

- **Client:** OnePac, a print-on-demand clothing shop at Heinrichstrasse 75, 8005 Zürich, Switzerland. Prices are in CHF. Current site: https://onepac.shop (WordPress + WooCommerce, being replaced).
- **Agency:** Pikfusion (pikfusion.com).
- **Goal:** a fully custom-coded online shop with **no WordPress, WooCommerce or CMS**. It has a **3D Design Studio** where customers place a logo, photo or text on a garment and rotate it 360°.
- **Timeline:** built module by module (section 11). Staging review with OnePac before launch.

## 2. Decided stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router), React, TypeScript (strict) |
| Styling | Tailwind CSS |
| Database | PostgreSQL + Prisma |
| Validation | zod, on every server input |
| File storage | Cloudflare R2 (S3 API via `@aws-sdk/client-s3`, presigned uploads) |
| 3D | three.js via `@react-three/fiber` + `@react-three/drei`, GLB T-shirt model |
| 2D editor | Fabric.js |
| Print files | `@resvg/resvg-js` on the server (SVG → 300 DPI PNG) |
| Background jobs | `pg-boss` (runs on the same Postgres; no Redis) |
| Payments | Stripe Checkout (hosted) + webhooks. Methods: card, TWINT, PayPal, Apple Pay, Google Pay |
| Email | Resend + React Email |
| Auth | Auth.js. **Admin only** in v1; customers check out as guests |
| Images | `sharp`, used **only** in background work (the import script, the upload job and the print job, which converts WebP uploads to PNG), never per request |
| Monitoring | Sentry, plus Plausible (cookie-less analytics) |
| Tests | Vitest (unit), Playwright (checkout and studio flows) |
| Package manager | pnpm |

## 3. Hosting (Decided): Hostinger KVM 1

- **Server:** 1 vCPU, 4 GB RAM, 50 GB NVMe. Ubuntu LTS. Docker Compose runs `app`, `db`, `caddy`, and later `app-staging` and `db-staging`.
- **CDN:** Cloudflare (free plan) in front for DNS, caching and DDoS protection.
- **Memory caps:** app about 1.5 GB, Postgres tuned for about 1 GB, a 2 GB swap file.
- **Never build on the server.** GitHub Actions builds the image, pushes it to GHCR, and deploys over SSH (`docker compose pull && up -d`). Keep the previous image tag for rollback.
- **Print rendering is CPU-heavy.** It runs in a pg-boss queue with **concurrency 1**, never inside a web request.
- **Staging** (`staging.onepac.shop`) runs during the build. After launch it is stopped and started only for testing.
- **Backups:** nightly encrypted `pg_dump` to R2, kept 30 days. Hostinger's weekly backups come on top.
- **Upgrade path:** KVM 2 (2 vCPU, 8 GB), with no code changes.

## 4. Catalogue model

The current shop has 2,288 products: **505 designs**, each on one or more of 6 product types (T-shirt 323, cap 497, sweatshirt 499, sleeveless 323, hoodie front/back 323 each), × 6 colours × 4 sizes. (The brief originally estimated ~120 designs; the first real dry run showed 505.) **Store each design once.**

- **Garment:** T-shirt, Hoodie (front), Hoodie (back), Sweatshirt, Sleeveless, Cap. Each has a base price in CHF, print areas per side (cm), a 3D model URL and a `studioEnabled` flag.
- **Colour:** Black, Blue, Green, Red, White, Yellow (use these names, matching current stock).
- **Size:** S, M, L, XL.
- **GarmentVariant:** garment × colour × size. SKU format: `OP-<GARMENT>-<DESIGNNO>-<COLOUR>-<SIZE>`.
- **Theme:** Africa, Animal, City, Quote and so on (from WooCommerce categories).
- **Design:** title, slug, theme, print-ready artwork, preview, tags, `active`, `hiddenForLicensing`.
- **Listing:** design × garment = one product page. Stores SEO fields and the legacy WooCommerce IDs and URL.
- **Customisation:** studio output. Fabric JSON per side, uploads used, DPI per layer, preview URLs, print-file URLs.
- **Upload, Cart/CartItem, Order/OrderItem** (frozen snapshot of price, variant and design), **ShippingZone/ShippingRate, AdminUser** (roles `OWNER`, `PRODUCTION`) + **AuditLog, Redirect, Setting** (VAT rate, VAT registered, second-side surcharge, email texts).

Current prices: T-shirt CHF 49.99, cap CHF 35.00. The second print side is a surcharge (the prototype used CHF 12; it's configurable in admin).

## 5. Hard rules

1. **Prices are calculated on the server only.** The client sends IDs and quantities, nothing else.
2. **Orders are created or marked paid only from the Stripe webhook** (`checkout.session.completed`). Verify the signature, make it idempotent on the event ID, and never trust the success-page redirect.
3. **Secrets live only in `.env` / server env.** Never commit them, log them, or paste them into chat. Keep `.env.example` up to date.
4. **Prices are shown in CHF including VAT.** VAT rate and registration are settings (standard Swiss rate is 8.1% today). Never hard-code them.
5. **Swiss e-commerce requirements (UWG Art. 3(1)(s)):**
   - Impressum linked in every footer (identity, address, email).
   - Customers can review and correct the order before paying.
   - A terms checkbox at checkout.
   - An instant order-confirmation email.
   - Shipping cost shown before payment.
6. **Designs with licensed brands are imported hidden:** NBA teams, Batman, Spiderman, Superman, Harley-Davidson, Rolling Stones, and anything else flagged.
7. **Accessibility:** semantic HTML, keyboard-usable studio controls, alt text, AA contrast.
8. **Anything heavy** (print rendering, image resizing, emails) goes to the job queue.

## 6. 3D Design Studio spec

- Flat Fabric.js editor per side, **front and back, 30 × 40 cm each**.
- Multi-layer: images, text (Archivo Black, Bebas Neue, Permanent Marker, with automatic contrast against the garment colour), ready-made designs.
- Each layer can be moved, scaled, rotated, deleted and reordered.
- Presets: centre, left chest, full back. Width shown in cm.
- Live 3D preview: GLB model with separate front and back UV panels. Each editor canvas is the panel's `CanvasTexture`.
  - Orbit controls, auto-spin, Front/Right/Back/Left buttons, the 6 colours.
  - Lazy-loaded on `/studio` only. Falls back to a 2D mock-up without WebGL.
- Uploads: PNG, JPG, WEBP, SVG, at most 15 MB, sent directly to R2 via a presigned URL. The server checks the type and reads the pixel size.
- **DPI** = px width ÷ (printed cm ÷ 2.54):
  - 250 or more: good.
  - 150–249: warning.
  - Under 150: the customer must tick "I accept a blurry print", and the order is flagged in admin.
- Print file: per used side, a **3543 × 4724 px transparent PNG** (30 × 40 cm at 300 DPI), rendered by resvg in the job queue after payment, from an SVG the server builds from the saved, sanitised Fabric JSON (never an SVG sent by the browser).
- 3D snapshots (front and back) are captured in the browser on add-to-cart and stored with the customisation.
- v1: **T-shirt only**. Other garments come later; keep the code garment-agnostic.
- Earlier single-file prototype: `prototypes/onepac-3d-studio.html` (if present). It used three.js r147 and a procedural shirt; reuse its UX, not its code.

## 7. WooCommerce migration (`scripts/migrate-woo/`)

- Read-only REST key (`WOO_CONSUMER_KEY` / `WOO_CONSUMER_SECRET`). Endpoints: `/wp-json/wc/v3/products`, `/products/{id}/variations`, `/products/categories`, `/products/tags`, plus WP pages. 100 per page.
- Save the raw JSON snapshot to `data/woo-snapshot/<date>/` (git-ignored). Then transform separately, so the transform can be re-run offline.
- Split titles into garment + design. Example: `DTG / DTF Print On Demand T-Shirt Afro Pride` → garment T-shirt, design "Afro Pride". Group by design name.
- The inconsistent hoodie-front slugs (`/africa/`, `/animal/`, `/city/`, `/quote/`) are **category** slugs ("Hoodie Front Animal") and redirect to the theme. Categories are flat "<Garment> <Theme>" / "<Garment> <Design>"; see docs/decisions.md. Hand fixes go in `scripts/migrate-woo/mapping.json`.
- Download images to R2 and make WebP thumbnails.
- Rewrite descriptions from one template per garment. The old ones wrongly say "Full Color Custom Hoodie Printing" on T-shirts.
- Generate SKUs. Build the `Redirect` table for every old product, category and page URL (about 600 sub-category links included).
- Print a report: products in, designs and listings out, images copied, unmapped URLs (target: 0), unparsed titles.
- The script must be **idempotent** (it runs again just before go-live).
- Don't migrate customer passwords. Past orders go to a CSV archive only.

## 8. Pages

Public:
- `/`
- `/shop`, `/shop/[garment]`
- `/themes/[theme]`
- `/p/[garment]/[design]`
- `/studio`
- `/cart`
- `/order/[number]`
- `/about`, `/contact`, `/faq`, `/shipping-returns`
- `/impressum`, `/privacy`, `/terms`

Admin (`/admin`, OWNER/PRODUCTION roles, 2FA):
- orders board: Paid → In print → Ready for pickup | Shipped → Completed, plus Cancelled and Refunded
- order detail / A4 job sheet
- designs, garments, uploads review, redirects, settings

Other routes:
- `sitemap.xml`, `robots.txt`, canonical tags, Product structured data.
- A middleware/edge lookup of the `Redirect` table that logs misses.

## 9. Brand

ONE·PAC: "Print your story", "Wear your story". Cream background, dark green, clean and modern. Take exact colours and type from the client's demo: https://onepac-creative-studio.fondmole10.chatgpt.site/. Ask if anything is unclear. Avoid the demo's known bugs: text colour invisible on dark garments, incomplete German translation, HTML entities like `&#038;`. v1 is English only, but keep strings in one place so German can be added later.

## 10. v1 scope

**In:**
- all public pages
- the 3D studio for T-shirts
- cart and Stripe checkout
- order and status emails
- admin board, job sheet, catalogue admin
- migration + redirects
- legal pages (texts come from OnePac)
- SEO basics
- VPS deploy, backups, monitoring

**Out (later upsells):**
- customer accounts
- 3D for other garments
- German version
- discount codes
- saved-design gallery
- bank transfer

## 11. Build plan (module by module)

We build one module at a time, with no day-based schedule. A module is done when its "done when" list holds, typecheck, lint and tests pass, and it is deployed to staging (once staging exists). Then the next module starts. Tests (Vitest, plus Playwright for user flows) are written inside each module, not in a separate QA phase.

| # | Module | Scope | Done when | Needs from OnePac |
|---|---|---|---|---|
| 1 | **Foundation** ✅ | Repo, pnpm, lint/format, Prisma schema + seed, Docker Compose, Caddy, GitHub Actions → GHCR → VPS, backups | CI green, images on GHCR, staging live at `staging.onepac.shop` | Hostinger SSH access (staging is the only open item) |
| 2 | **Design system** ✅ (brand values provisional) | Tokens from the client demo, fonts, layout (header, footer with Impressum), buttons, forms, product card, price display | Components render on a style page, AA contrast checked | Confirm demo colours/type if unclear |
| 3 | **Catalogue migration** ✅ (images to R2 pending an R2 bucket) | `scripts/migrate-woo/` (section 7): snapshot, transform, images to R2 + WebP, SKUs, redirects, report | Idempotent dry run on the real shop: 0 unmapped URLs, unparsed titles listed | WooCommerce read-only key, R2 bucket |
| 4 | **Storefront** ✅ (prices provisional until OnePac confirms them) | `/`, `/shop`, `/shop/[garment]`, `/themes/[theme]`, `/p/[garment]/[design]`, about/contact/FAQ/shipping pages | Browse and view every migrated listing with correct CHF prices | Prices per garment |
| 5 | **3D Design Studio** (code ✅: editor, uploads, 3D preview, 3D cart snapshots, model upload in admin; shows a stand-in shirt until OnePac's GLB is uploaded) | Section 6: Fabric editor, uploads, DPI checks, 3D preview, snapshots, add-to-cart | Customer can design a T-shirt front + back and add it to the cart | T-shirt GLB model |
| 6 | **Cart & checkout** (code ✅; a real Stripe test payment needs the Stripe key + staging) | Cart, server pricing, shipping, Stripe Checkout, webhook → order, confirmation and status emails, `/order/[number]` | Test payment (card, TWINT) creates exactly one paid order and sends the email | Stripe account, shipping rates, VAT status |
| 7 | **Admin & production** ✅ | Auth.js + 2FA, orders board, order detail + A4 job sheet, print-file jobs, catalogue admin, uploads review, redirects, settings | Staff can take an order from Paid to Completed and download print files | Staff list and roles |
| 8 | **Legal & SEO** ✅ (legal texts are drafts until OnePac confirms them) | Impressum, privacy, terms, sitemap, robots, canonicals, structured data, redirect middleware with miss logging | All legal pages live, old URLs redirect | Legal texts, Impressum email and phone |
| 9 | **Launch** (prep ✅: monitoring, launch check, backup test, runbook `docs/launch.md`; the launch itself needs server access and OnePac sign-off) | Staging review with OnePac, final migration, DNS cutover, live test orders (refunded), monitoring | Live on `onepac.shop`, backups verified by a test restore | Sign-off from the staging review |

Order: 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9. Modules 3 and 5 are the riskiest, so start each one's blocker request (WooCommerce key, GLB model) early, even before the module itself starts.

## 12. Environment variables (`.env.example`)

```
DATABASE_URL=
NEXT_PUBLIC_SITE_URL=
AUTH_SECRET=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET=
R2_PUBLIC_URL=
RESEND_API_KEY=
EMAIL_FROM=
ADMIN_ALERT_EMAIL=
SENTRY_DSN=
WOO_BASE_URL=https://onepac.shop
WOO_CONSUMER_KEY=
WOO_CONSUMER_SECRET=
```

## 13. Open questions (waiting on OnePac)

The full request list sent to OnePac (21 numbered items, ticked off as answers arrive): https://claude.ai/artifact/V6nHP26XveG8M3sUtuxWRY

- Original print-ready artwork files for the ~120 designs (WordPress probably only has mock-ups).
- VAT registered? VAT number?
- Shipping carrier and rates for CH, EU and the rest of the world, plus any free-shipping threshold.
- Which licensed-brand designs, if any, are actually licensed.
- Keep PayPal? (Bank transfer is dropped.)
- Hostinger account: EU data centre choice and SSH access.
- Legal texts and who writes them.
- Second-side surcharge and per-garment prices.
- Business email and phone for the Impressum (replace the current Yahoo address).

Until an answer arrives, use a clearly marked placeholder (`TODO(onepac): …`) and keep going.

## 14. Working style

- Small, reviewable commits.
- Run typecheck, lint and tests before saying something is done.
- Put new decisions in `docs/decisions.md` (date, decision, why).
- If a task would break a rule in section 5 or change a **Decided** item, stop and ask.
