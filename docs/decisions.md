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

## 2026-12-01: Module 2, design system

- **Brand values are provisional.** The client demo (onepac-creative-studio.fondmole10.chatgpt.site) could not be reached: this environment's network blocks it, and a separate fetch could not resolve the host at all. All colours and fonts live in `src/app/globals.css` and the font setup in `src/app/layout.tsx`, marked `TODO(onepac)`, so swapping in the real values is a one-file change.
- **Semantic tokens only** (`bg`, `surface`, `fg`, `primary`, `danger`, ...). Components never use raw hex values or Tailwind's default palette.
- **Contrast is enforced by a unit test** that reads the real token values from `globals.css` and checks every text/background pair for WCAG AA (4.5:1 text, 3:1 borders and focus ring). The focus colour was chosen to stay at least 3.2:1 on cream, surface and dark green.
- **Playwright + axe** check every page for WCAG 2.2 A/AA violations and test keyboard behaviour (skip link, mobile menu, colour swatches), on a desktop and a mobile viewport, against the standalone build.
- **`images.unoptimized: true`.** Next's image optimiser runs sharp per request, which the brief rules out. The import script and upload job will write ready-made WebP sizes to R2 instead.
- **`/styleguide`** is a living style guide, hidden in production unless `ENABLE_STYLEGUIDE=true` (turn it on for staging reviews).
- **Garment colour picker uses native radio buttons**, so arrow keys and screen readers work without custom code. Check marks pick black or white by contrast (`mostReadable`), which also fixes the demo's "invisible text on dark garments" bug class for the studio later.

## 2026-12-01: Module 3, catalogue migration

- **Four separate steps** (`fetch` → `plan`/`apply` → `images`, plus `orders-csv`). Only `fetch` talks to WooCommerce; the transform is a pure function of snapshot + `mapping.json` + garments from the DB, so it can be re-run offline and is unit-tested against a synthetic snapshot.
- **All corrections live in `scripts/migrate-woo/mapping.json`**, never in code, so the go-live re-run reproduces them.
- **The hoodie-front slugs (`/africa/`, `/animal/`, …) are treated as product URLs** and redirect to that hoodie's listing, not to the theme page. I first guessed theme redirects and removed them: the brief lists them as product slugs. To confirm against the real snapshot.
- **New `ListingImage` table** (listing, optional colour, source URL, R2 key, size). The source URL is unique, which makes image imports idempotent. Images are stored as `<key>/{400,800,1200}.webp`; keys are a hash of the source URL and cached as immutable.
- **Design numbers are assigned once** (next free number) and never change on re-runs, because they are part of SKUs.
- **The migration owns imported fields until go-live** (titles, themes, tags, licensing flag, listing copy, images, `WOO_*` redirects). It never touches prices, `active`, artwork, or `MANUAL` redirects created in admin.
- **Licensed-brand detection** covers the brief's list plus Marvel, DC Comics, Disney and Star Wars, and all 30 NBA teams. Team names that are ordinary words (Heat, Magic, Kings, Jazz, ...) only count next to their city, so "Feel The Heat" stays visible.
- **Duplicates** (same design and garment) keep the lowest Woo id; all of them redirect to the one listing.
- **Orders CSV** is written with mode 600 under `data/`, with spreadsheet-formula injection neutralised.
- **`@aws-sdk/client-s3` is a runtime dependency** (the studio's presigned uploads need it later); `sharp`, `he` and `p-limit` are dev dependencies used only by scripts.

## 2026-12-01: Module 4, storefront

- **No database access at build time.** Every catalogue page reads a runtime value first (params, searchParams or `connection()`) inside `<Suspense>`, then calls cached data functions. The Docker build has no database, and CI proves it: the build runs with `DATABASE_URL` pointing at a dead port. Pages still ship a prerendered shell (header, footer, headings) and stream the catalogue in the same response.
- **Catalogue reads are cached** with `"use cache"`, `cacheLife("minutes")` and the tag `catalogue` (`src/lib/catalogue/index.ts`). Admin edits in module 7 will call `revalidateTag("catalogue")`. The cache is in memory, which is fine for one server.
- **Visibility lives in one place** (`src/lib/catalogue/queries.ts`): a design is public when active, not hidden for licensing, and it has an active listing on an active garment. Integration tests cover hidden, inactive and listing-less designs.
- **The shop shows one card per design** (its T-shirt listing first, with "+N more styles"); `/shop/[garment]` shows every listing of one garment. Sorting and pagination happen in memory: the whole catalogue is ~120 designs.
- **Display prices come from the server** (base price + variant delta). The product page shows the selected variant's price but will only ever send the variant id to the cart.
- **Unknown products return a "soft 404"** (status 200 + `noindex`) for now, because `notFound()` runs after streaming starts. Real 404 status codes come with the Proxy in module 8, which already does the redirect-table lookup and can check slugs before rendering.
- **Filters and sorting are plain links**, so they work without JavaScript and every state has a shareable URL. Query strings are validated with zod and fall back to defaults instead of erroring.
- **Product images use a plain `<img srcset>`** of the pre-made R2 WebP sizes, since Next's optimiser is off.
- **The mobile menu no longer uses `usePathname()`**: on dynamic routes it forces the whole layout to wait for request data. It closes on link click instead.
- **Integration tests run in their own Vitest project, one file at a time**, against `TEST_DATABASE_URL` (a separate database in CI), because they wipe catalogue tables.

## 2026-12-01: First real dry run of the migration

Ran `fetch` + `plan` against onepac.shop (read-only key). Result: 2,288 products → **505 designs**, 2,288 listings, 14 themes, 12,923 images, 5,355 redirects, **0 unmapped URLs, 0 unparsed titles**. `apply` was run twice into a scratch local database: the second run created nothing.

What the real data changed:

- **About 500 designs, not ~120.** The T-shirt alone has 323 different designs, and ~180 country designs exist only on sweatshirts and caps. Every product is one design on one garment; there are no duplicates. CLAUDE.md section 4 is corrected.
- **Categories are flat**, named "<Garment> <Theme>" ("T-Shirt Animal", "Cap Animals", "Hoodie Front Animal") or "<Garment> <Design>" ("Sweatshirt Wales"). The transform strips the garment, groups the same name across garments, and treats a group with ≥ 2 different designs as a **theme**, otherwise as that design's own category. Plurals are merged ("Animals" → "Animal"). The tree-shaped case still works and is still tested.
- **The odd hoodie-front slugs (`/animal/`, `/africa/`, …) are category slugs** ("Hoodie Front Animal"), so they redirect to the theme page. My earlier note saying they were product URLs was wrong.
- **Sizes are "Small/Medium/Large/XL"** in variations; aliases added. Colours match our six names exactly.
- **Photos shared between products** (75, e.g. the "Houston Texas" sweatshirt uses the "East Coast" photos): `ListingImage` is now unique per listing + source URL instead of per source URL, each photo is copied to R2 once, and the report lists them because they are probably wrong photos in WooCommerce.
- **Prices seen in WooCommerce:** T-shirt 49.99, hoodie (front or back) 69.99, sweatshirt 59.99, sleeveless 39.99, cap 35.00. Sleeveless differs from the seed placeholder (44.99).
- **0 orders came back** from the orders endpoint. Either the shop has none, or the key's user cannot see them; to check with OnePac before relying on the CSV archive.
- **`/blog`** (the only unmapped URL) now redirects to the home page via `mapping.json`.

## 2026-12-01: Module 5, studio (first part)

- **Editor coordinates are "logical pixels": 2 px per mm**, so the 30 × 40 cm print area is a 600 × 800 canvas, scaled with CSS. Print files are rendered later from the SVG export at 300 DPI, so this resolution only affects editing. Widths are shown in cm.
- **One Fabric canvas per side**, both mounted, only the active side visible. Layer metadata (layer id, kind, upload id, design id, pixel width, auto-colour flag) is stored on the Fabric objects via `FabricObject.customProperties`, so it survives `toObject()` and comes back with `loadFromJSON()`.
- **New images start as large as they can while staying at ≥ 250 DPI** (capped by the preset size). DPI is shown per layer; under 150 DPI the customer must tick "I accept a blurry print". Vectors (SVG) have no DPI limit.
- **Text defaults to "auto colour"**: black or white, whichever reads better on the garment, and it updates when the garment colour changes (the demo's invisible-text bug). Picking a manual colour with less than 3:1 contrast shows a warning.
- **Keyboard:** everything is reachable with buttons and inputs (layers, presets, width, rotation, text, font, colours). The editor area is `role="application"` so arrow keys move the selected layer (Shift for 1 cm steps), Delete removes it and Escape deselects.
- **The preview is a 2D SVG mock-up for now**; it is also the required no-WebGL fallback. The three.js GLB preview replaces it once OnePac provides the T-shirt model.
- **Fonts** come from `next/font/google` on `/studio` only. Fabric gets the hashed family names next/font generates; the print-file job (module 7) maps them back to the real font files for resvg.
- **The studio loads in the browser only** (`next/dynamic`, `ssr: false`) and only on `/studio`, so Fabric never reaches other pages' bundles.
- **The price panel is display only**: the cart (module 6) recomputes base price + second-side surcharge on the server from the saved design.
- **Still to do in module 5:** presigned R2 uploads with server-side type and pixel-size checks, saving the customisation with front/back snapshots, and the 3D preview.

## 2026-12-02: Module 5, uploads and saving designs

- **Uploads go browser → storage directly** with a presigned PUT (10-minute link). The app only registers the upload (`POST /api/uploads`) and then verifies it (`POST /api/uploads/[id]/complete`), so 15 MB files never stream through the 1-vCPU server.
- **The server checks the real file, not its name:** the type comes from the first bytes (PNG/JPEG/WEBP/SVG), the pixel size from the image headers, with EXIF rotation applied for phone photos. A small hand-written parser does this, because sharp is not allowed per request. Rasters over 144 megapixels are refused (decompression bombs in the print job).
- **SVGs with scripts, event handlers, `foreignObject`, external links or entities are refused.** Stored SVGs are also served with `nosniff` and a sandboxing CSP (local driver), and they are only ever shown through `<img>` and rendered by resvg.
- **Saving a design rebuilds it on the server** (`src/lib/studio/sanitize.ts`): only text and image layers, a fixed list of properties with clamped numbers, image sources taken from our own records (upload id → storage URL, design id → preview), fonts from an allowlist by id, DPI recomputed from the server-measured width. The client's Fabric JSON and DPI are never trusted. This also means the print job can only ever fetch our own files.
- **Under 150 DPI the save is refused unless the customer accepted the blurry print**; the customisation is then flagged (`lowDpiAccepted`) for admin.
- **Front/back snapshots** (PNG, max 2 MB each, checked by magic bytes) are stored as `previews/<customisation>/<side>.png`. They are 2D for now; 3D snapshots replace them once the 3D preview exists.
- **A local storage driver** stands in for R2 in development and tests (`.data/`, git-ignored). Its upload URLs are HMAC-signed with an expiry. It is refused in production unless `STORAGE_DRIVER=local` is set explicitly (only for the Playwright run against the production build).
- **Simple in-memory rate limits per IP** on uploads and saves (single server; Cloudflare in front).
- **Saving a design is a "Save design" button for now**; it becomes "Add to cart" (save, then add the customisation by id) in module 6. Orphaned designs and uploads that never reach an order will be cleaned up by a job in module 7.

## 2026-12-02: Module 6, step 1: cart

- **Guest cart in an httpOnly cookie** (`op_cart`, a random 96-bit id, 30 days, `SameSite=Lax`, `Secure` in production). No customer accounts in v1.
- **All pricing in one server function** (`src/lib/cart/pricing.ts`): garment base price + variant delta, the second-side surcharge for studio designs printed front and back (from settings), shipping from the zone of the chosen country (rest-of-world zone as fallback, free above a rate's threshold), and the VAT contained in the total when VAT-registered. Checkout (step 2) will freeze exactly this result.
- **Cart actions take ids and quantities only** and check them: a variant must belong to the listing's garment, a studio design gets the variant of its own colour in the chosen size, a shipping rate must belong to the country's zone, quantities are 1–99, and every change is scoped to the visitor's own cart id. Products that stop being sold stay in the cart but out of the totals, with a note.
- **The cart page works without JavaScript**: plain forms on server actions; a small client script only auto-submits the quantity, country and method controls.
- **Server actions call `refresh()`**: in Next 16 they don't refresh the page on their own, so without it the cart and the header count stayed stale.
- **Reading the clock needs `connection()` first** (the cart-expiry check): partial prefetching prerenders cookie-based parts too, where `new Date()` is not allowed.
- **Country and shipping method are stored on the cart**, so the shipping cost is shown before payment (UWG) and checkout charges the same.
- **The studio's last step is now "Add to cart"**: choose a size, save the design, add it by id, go to the cart.

## 2026-12-02: Module 6, step 2: Stripe Checkout, webhook, order page

- **"Continue to payment" re-prices and freezes the cart** (`CheckoutAttempt.snapshot`, zod-validated) and creates a Stripe Checkout Session from exactly those numbers (unit price incl. surcharge per line, one fixed shipping option). Building the session parameters asserts that Stripe's total equals the snapshot total. The attempt id is the Stripe idempotency key.
- **Orders are created only by the signed webhook** (`/api/stripe/webhook`, rule 5.2). The signature is checked on the raw body; then, in one transaction: the event id is inserted with `ON CONFLICT DO NOTHING` (a re-delivery stops there), the checkout attempt row is locked with `FOR UPDATE` (so `completed` + `async_payment_succeeded` for one payment can't make two orders), and the order is built from the snapshot, not by re-pricing. Concurrent duplicate deliveries are covered by a test.
- **The amount Stripe charged is compared with the snapshot.** A mismatch still creates the order (the money is taken) but writes `CHECK PAYMENT` into the internal note for staff.
- **Delayed payment methods**: `completed` with `payment_status` other than `paid` waits for `async_payment_succeeded`; `expired` / `async_payment_failed` close the attempt without an order.
- **Shipping country is locked in Stripe** to the one the shipping price was calculated for; pickup collects no address.
- **Order numbers `OP-<year>-<00001>`** come from a Postgres sequence (`order_number_seq`): concurrency-safe, never reused, gaps allowed.
- **Order pages need a secret key** (`/order/OP-2026-00015?key=<48 hex>`, compared in constant time), because order numbers are sequential. Without it the page is a not-found.
- **The success page (`/order/confirm`) never creates or changes anything**: it waits for the webhook's order (auto-refresh every 2 s for a minute), then redirects to the order page.
- **The cart keeps items added after checkout started**: only the snapshot's lines are removed when the order is created.
- **A fake payment gateway** stands in for Stripe's hosted page in development and the Playwright run (`PAYMENTS_DRIVER=fake`, refused in production otherwise). It cannot create orders: tests sign webhooks with a test secret exactly like Stripe does, so the real webhook route and order logic are what's tested.
- **Stripe SDK 23 with its fetch HTTP client** (works behind proxies). The webhook validates only the session fields it uses with its own zod schema, so a Stripe API-version change can't silently break orders.

## 2026-12-02: Module 6, step 3: emails and the job queue

- **pg-boss queue in the same Postgres** (`src/lib/jobs`). Workers start inside the app process from `instrumentation.ts` (one container on the KVM 1; `JOBS_WORKER=off` disables them, e.g. if they move to their own container). If they can't start, pages still serve and jobs wait in Postgres. Print rendering (module 7) will run in a worker thread so resvg doesn't block requests.
- **The confirmation email is queued inside the order's transaction**: pg-boss writes the job through the Prisma transaction (`prismaExecutor`), so an order never exists without its email job, and a failed order leaves no email behind. Tested both ways.
- **Each email is sent at most once**: an `EmailLog` row per (order, kind) is checked before sending, Resend gets an idempotency key `<orderId>:<kind>`, and the queue uses the same singleton key. Retries back off (5 tries, from 30 s, kept a week).
- **Emails**: order confirmation (UWG: instant), a "new order" alert to `ADMIN_ALERT_EMAIL`, and status emails for ready-for-pickup, shipped (with tracking), cancelled and refunded (`enqueueEmail`, used by the admin in module 7). Intros come from the `email.*` settings. Every email carries the Impressum address and contact email, and has a plain-text part.
- **Templates use React Email** with the brand colours written as hex values (email clients don't support CSS variables).
- **Mail drivers**: Resend when `RESEND_API_KEY` + `EMAIL_FROM` are set; otherwise a file mailbox (development, tests; refused in production unless `MAIL_DRIVER=file`).
- **The standalone server changes its working directory** to `.next/standalone`, so relative paths for the dev mailbox and local storage land there; the Playwright config passes absolute paths.
- **Two app processes on one database share its job queue.** Staging and production have separate databases, so they never take each other's jobs; any extra local server pointed at a test database will (that is how a stray dev server once "lost" a staff alert in a test run).

## 2026-12-02: Module 7, step 1: staff sign-in

- **Auth.js (v5) credentials sign-in, admin only**: email + password + a 6-digit authenticator code (TOTP, RFC 6238), all checked together. Every failure shows the same message. 2FA is mandatory; there is no account without it.
- **No library for passwords or TOTP**: scrypt from Node (`N=2^15, r=8, p=1`, salted, constant-time compare, also spent for unknown emails) and a 60-line TOTP checked against the RFC test vectors. One step (30 s) of clock drift is allowed; each code works once (the last used step is stored and claimed atomically).
- **TOTP secrets are encrypted at rest** with AES-256-GCM, key derived from `AUTH_SECRET` (HKDF). Rotating `AUTH_SECRET` signs everyone out and means re-enrolling.
- **Invite-only accounts**: `pnpm admin:invite <email> "<name>" OWNER|PRODUCTION` (or `docker compose run --rm migrate tsx scripts/admin-invite.ts …` on the server) prints a one-time setup link valid 48 hours; only its SHA-256 is stored. The setup page shows a QR code and the key as text, and the first code proves the app works before the account is enabled. Re-inviting someone resets their password and 2FA (lost phone). No self-service password reset by email, so a stolen mailbox isn't enough to take over an account.
- **Sessions are signed JWT cookies for 8 hours**, but every admin page and action re-reads the account (`requireAdmin`), so deactivating someone locks them out on their next click. Roles: `OWNER` (everything) and `PRODUCTION`; owner-only pages (settings) show a not-found to production staff.
- **Rate limits**: 20 sign-in attempts per IP and 8 per email per 15 minutes (in memory; one app process). Logins, failed logins, invites and enrolments go to `AuditLog`.
- **Route groups**: the shop pages moved into `src/app/(shop)` with the header/footer layout; the admin (`src/app/admin`) has its own chrome and is `noindex`. URLs didn't change.
- **Not a 404 status for a wrong role**: admin pages stream, so the status is already sent; the server-side check still means no admin content is sent.

## 2026-12-02: Module 7, step 2: orders board and job sheet

- **Board at `/admin`**: columns Paid, In print, Ready for pickup, Shipped, oldest paid first (first in, first printed). Completed, cancelled and refunded orders are a second tab. Search by order number, name or email.
- **Allowed moves**: Paid → In print → Ready for pickup (pickup) or Shipped (delivery) → Completed. "Back" moves (In print → Paid, Ready → In print) undo a wrong click. Cancel and Refund are **owner only** and need a confirmation tick.
- **A move only applies if the order is still in the status the staff member saw**, so two people clicking at once can't double-move it. The status, the audit entry and the customer email job are written in one transaction.
- **Customer emails** go out for Ready for pickup, Shipped (with the tracking number), Cancelled and Refunded, each at most once per order, even after back-and-forth clicks.
- **"Mark refunded" doesn't move money.** The owner refunds in the Stripe dashboard first; the button says so. Refunding through the Stripe API from the admin can come later.
- **Order page**: items with previews and SKU, low-DPI flag, print-file status and downloads (the files themselves come in step 3), catalogue artwork download (TODO(onepac) until originals arrive), customer, delivery, history with who did what, emails sent, and a staff-only note.
- **A4 job sheet** (`/admin/orders/<number>/sheet`): opens without the admin header, prints on one A4 page per order where possible, with a QR code back to the order and Printed / Checked / Packed boxes.

## 2026-12-02: Module 7, step 3: print files

- **When**: the Stripe webhook queues one `print-file` job per printed side of every customer design in the order, inside the order's transaction (like the emails). The admin order page shows Queued / Rendering / Ready / Failed per side.
- **Concurrency 1** (`localConcurrency: 1`), 2 retries with backoff; after that the side shows **Failed** with the reason and a **Retry** button (audited).
- **The print SVG is built on the server from the sanitised Fabric JSON**, not from an SVG export sent by the browser. The browser's SVG would be untrusted input (scripts, external URLs, anything); the sanitised JSON only holds what we validated, and image sources come from our own upload/design records. This is a small change to the wording of CLAUDE.md section 6 ("rendered from the editor's SVG export"); the result is the same file.
- **It reproduces Fabric 7's geometry** (origin point, rotation about the centre, scale/flip, and text metrics: line height = font size × 1.13 × line height, baseline at 0.778). A Playwright test draws the same layers with real Fabric.js in Chromium and with our resvg path: the inked area matches to within 1 editor pixel (0.5 mm), 96–100 % overlap. Breaking the maths makes it fail.
- **Output**: per printed side, a transparent PNG of the print area at 300 DPI (30 × 40 cm → 3543 × 4724 px), rendered by `@resvg/resvg-js` `renderAsync` (runs off the main thread), with only our fonts and no system fonts or external files.
- **Fonts**: Archivo Black and Bebas Neue (SIL OFL) and Permanent Marker (Apache 2.0) TTFs are committed in `assets/fonts/` with their licences, and copied next to the server in the Docker image.
- **WebP uploads are converted to PNG with sharp inside the print job** (resvg can't embed WebP). That keeps the rule's intent: sharp never runs in a web request, only in background jobs.
- **Ready-made designs print from `artworkUrl`**, falling back to the preview image until OnePac supplies the originals (TODO(onepac)).
- **Print files are private to staff**: downloaded through `/api/admin/print-files/<side>` (signed-in staff only, named `<order number>-front.png`), stored under an unguessable key.

## 2026-12-02: Module 7, step 4: catalogue admin, uploads review, cleanup

- **Who may change what**: owner and production staff can edit designs (title, theme, tags, active, hidden for licensing, print artwork), switch single product pages off, and review uploads. Garment prices, settings (VAT, second-side surcharge, email texts), shipping rates and redirects are **owner only**; production staff don't see those menu items and get the not-found page if they open them. Every change goes to `AuditLog` with what changed.
- **Prices are typed in CHF** (`49.90` or `49,90`) and stored in Rappen. A size adjustment applies to that size in every colour. Catalogue changes refresh the shop's cached catalogue at once (`updateTag`).
- **Print artwork upload**: PNG, JPG or SVG up to 50 MB, straight to storage with a presigned URL. The server then reads the file's first bytes to check the real type and pixel size, refuses SVGs with scripts or external links, and deletes anything it refuses.
- **Redirects are stored as entered** and followed at lookup time through up to 5 hops, so re-pointing B also changes where A → B ends up. A redirect that would loop is refused, and `/`, `/admin`, `/api` and `/_next` can't be redirected. Paths are normalised (lower case, no trailing slash, no domain). Saving a redirect clears the matching "not found" entry. Misses are listed most visited first and can be dismissed; recording them is the redirect middleware's job (module 8).
- **Uploads review** lists customer images used in paid orders (oldest first), with size, lowest DPI and the order links; staff mark them reviewed with an optional note. It is a check, not a gate: printing doesn't wait for it.
- **Nightly cleanup** (pg-boss schedule, 03:17 Zürich time): deletes expired carts; customer designs older than 30 days that are in no cart and no order, with their previews and print files; and uploads no design uses after 48 hours. A design that a checkout from the last 48 hours refers to is kept, so a payment page left open can still create its order. Batches of 500 per run. Nothing that belongs to an order is ever deleted.
- **Hidden products show the not-found page with status 200**, because shop pages stream. Search engines are told `noindex`. A real 404 status for gone products comes with the SEO work in module 8.

## 2026-12-02: Module 8: legal pages and SEO

- **Redirects run in `src/proxy.ts`** (Next 16's renamed middleware, Node.js runtime). The shop's own routes pass straight through. Anything else is looked up in the `Redirect` table, which the proxy keeps in memory and reloads every minute (`REDIRECTS_TTL_MS`), so an old URL costs no database query. Chains are followed, so the visitor gets one hop. Only `utm_*` query tags are carried over (old WooCommerce parameters like `add-to-cart` are dropped).
- **Trailing slashes are removed by the proxy** (`skipTrailingSlashRedirect`), so old `/product/x/` links take one redirect instead of a 308 then a 301. Old WordPress sitemaps (`/product-sitemap.xml`, `/sitemap_index.xml`) redirect to `/sitemap.xml`.
- **Not-found paths are counted in memory and written every 10 s** in one batch, with redirect hits. Limits: 5,000 distinct paths in `RedirectMiss` (after that only known ones count up), 1,000 buffered per process, paths up to 300 characters, and scanner noise (`/wp-*`, `.php`, dotfiles, …) is ignored. Counts still in memory are lost on a restart, so they're approximate. If the database is unreachable, pages are served without redirects rather than failing.
- **The proxy uses `pg` directly, not Prisma**: it's bundled separately and should stay small (2 connections).
- **Legal pages are drafts** written from what the shop actually does (processors, the one `op_cart` cookie, the cleanup retention times, Stripe payment, the uploads review). They show a "draft" notice until OnePac or their lawyer confirms them (`draft: false` in `src/content/legal.en.ts`). Operator details (legal name, responsible person, email, phone, UID) are set once there; the VAT number comes from the admin settings when the shop is VAT registered. TODO(onepac) markers list what's missing.
- **Missing products answer 200 with `noindex`, not 404**: shop pages stream, so the status is sent before the lookup. Calling `notFound()` in `generateMetadata` didn't change that, even for crawlers. Search engines treat it as a "soft 404" and drop the page. Old product URLs are redirected anyway, so this only affects hidden or mistyped products.
- **Canonicals**: page 1 of a listing is the bare path; later pages keep only `?page=N`, so every product is crawlable while sort and filter variants fold together. Products use their `/p/<garment>/<design>` path.
- **Structured data (JSON-LD)**: Product with a CHF `Offer` (an `AggregateOffer` when sizes cost different amounts), `BreadcrumbList` from every breadcrumb trail, and `ClothingStore` + `WebSite` on the home page. Product images appear once they're on R2.
- **robots.txt is static** and uses the build's site URL (production in the Docker image). Staging stays out of search engines through Caddy (`X-Robots-Tag: noindex` and a password), not robots.txt, because staging runs the production image.

## 2026-12-03: Module 9: launch preparation and monitoring

- **Sentry reports errors only** (no performance tracing, no session replay) from the server, the browser and failed background jobs (tagged by queue; the job is still retried). Without `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` nothing is loaded, so development and tests are unaffected.
- **No personal data goes to Sentry**: `sendDefaultPii` is off, and every event and breadcrumb is scrubbed before sending. That covers emails (URL-encoded ones too), phone numbers, tokens in URLs (`token`, `t`, `key`, `session_id`, `code`), cookies, form bodies, user identity and sensitive headers, at any depth. Order numbers, prices and ids stay readable. This was checked with a real end-to-end run against a local ingest, which found two leaks; both are fixed and covered by tests.
- **`@sentry/nextjs` is a server external package**: bundled, it failed to resolve its own files in the standalone build. It is pinned to an exact version.
- **Plausible loads only when the page's hostname is exactly `NEXT_PUBLIC_PLAUSIBLE_DOMAIN`** (`onepac.shop`), so staging, local runs and tests are never counted. It is cookie-less, so no consent banner is needed. It is not loaded in admin.
- **Env vars are validated when the server starts** (`instrumentation.ts`), so a misconfigured deploy fails its health check and rolls back instead of failing on the first checkout.
- **`pnpm launch:check`** lists what blocks launch: env (live Stripe keys in production, test keys on staging), draft legal texts and `TODO(onepac)` in content, an owner with 2FA, VAT and shipping settings, listings without images or artwork, sample designs, recent failed jobs, and with `--online` the Stripe account and webhook, the Resend domain and `/api/health`. It exits 1 while anything blocks.
- **`deploy/verify-backup.sh`** proves a backup restores: newest file younger than 36 hours, decrypts with the off-server key, restores into a throwaway Postgres, and checks the core tables hold data. Run monthly and before launch. Its Docker path is first exercised on the server; the restore and checks were tested here against a scratch database.
- **The launch runbook is `docs/launch.md`.** It covers the staging review, final migration, production config, DNS cutover, refunded live test orders, monitoring, rollback (the old WordPress host stays reachable by DNS for a week) and the backup test.

## 2026-12-03: Approved by the client: print SVG and sharp in the print job

- The two module 7 changes to CLAUDE.md are approved: the print SVG is built on the server from the sanitised Fabric JSON (section 6), and sharp may run in the print job to convert WebP uploads to PNG (section 2). CLAUDE.md now says so. Neither changes behaviour; the code has worked this way since module 7.

## 2026-12-03: Module 4 verified on the real catalogue

- **Every migrated listing was checked** against a local copy of the live shop (snapshot 2026-12-01, images copied to local storage). A crawl of all 2,062 sitemap URLs found:
  - all 2,031 visible listings show the right CHF price;
  - 2,024 have an image, and all 2,024 images load;
  - 0 broken internal links.

  The 7 listings without an image are the seed's sample designs (Lion Heart, Savanna Sunset, Wild Fox, Zürich Skyline). They are removed before launch, and the launch check blocks until they are.

- **Prices are the live shop's** (Sleeveless corrected to CHF 39.99). They stay provisional until OnePac confirms per-garment prices; the migration report flags any garment whose price differs from the old shop's.
- **Old links to hidden products go to the garment's shop page.** All 5,355 old URLs were followed. 264 targets were designs hidden for licensing (NBA teams, Batman, Harley-Davidson and so on), which showed "not found". The proxy now sends those to `/shop/<garment>` with a temporary 302 (or `/shop` if the garment is off). The 302 means that if OnePac confirms a licence and the design is shown again, the original redirect works again without a re-import, and search engines haven't dropped it. After the fix, every old URL lands on a real page.

## 2026-12-03: Module 5: 3D preview on a stand-in model

- **The 3D preview is built and works on a stand-in shirt** until OnePac's T-shirt model arrives. The stand-in is the 2D mock-up's outline, extruded and bevelled, so the print panels sit exactly where the print area is. It is labelled as a stand-in on the page.
- **The model contract for the real GLB** (`Garment.modelUrl`): a mesh named `Body`, coloured with the garment colour, and meshes `PrintFront` and `PrintBack`, UV-mapped 0–1 over the 30 × 40 cm print area, facing outwards. The model is scaled to fit. If it fails to load, the stand-in is shown instead. When the model arrives, upload it and set the T-shirt's `modelUrl`; no other code changes. (Admin doesn't edit `modelUrl` yet; it's a one-line database update or a seed change.)
- **The textures are clean renders of each side** (no selection handles), refreshed 120 ms after an edit, and reuse one texture per side.
- **three.js loads only on `/studio`** (a dynamic import), and only when the browser has WebGL. Otherwise the 2D mock-ups are shown, as before. The preview spins until the visitor turns it or picks a view, and doesn't spin with "reduce motion" set. The view buttons and Spin toggle are keyboard-usable; the canvas itself is hidden from screen readers.
- **Cart snapshots stay flat for now.** The spec asks for 3D front and back snapshots on add-to-cart. Those are worth taking from the real model, not the stand-in, so they come with the GLB. Until then the cart and admin show the flat 2D previews.
- Pinned: `three` 0.187.0, `@react-three/fiber` 9.8.2, `@react-three/drei` 10.7.9.

## 2026-12-03: Module 5: 3D cart snapshots and model upload

- **Cart and order pictures are now taken from the 3D preview** on add-to-cart: one 600 × 600 PNG per printed side, the shirt seen straight from the front or back, in its colour, with a transparent background. A separate camera renders them, so the customer's view doesn't move. Without WebGL (or if the capture fails), the flat print-area picture is used as before. This replaces the earlier plan to wait for the real model: the code is the same for any model, so the pictures improve by themselves once OnePac's GLB is uploaded.
- **The owner uploads the garment's 3D model in Admin ▸ Garments** (studio garments only). It goes straight to storage like artwork, then the server checks it before using it:
  - glTF 2.0 binary;
  - at most 30 MB;
  - parts named `Body`, `PrintFront` and `PrintBack`;
  - no Draco or KTX2 compression, because those need a decoder from another site.

  A refused file is deleted again and the message names the problem (e.g. "Missing: PrintBack"). "Use the stand-in shirt again" switches back. The old file stays in storage, and both changes are in the audit log. The studio loads models without the Draco decoder.

- **Staff sign-in limit per IP is a setting** (`LOGIN_IP_LIMIT`, default 20 per 15 minutes). Production keeps 20. The browser tests set 200, because every test signs in from the same address; the suite had just reached the limit. The per-account limit (8) is unchanged.
- **Tests build real `.glb` files** (`e2e/fixtures/glb.ts`). An e2e test uploads a wrong file, a model missing a part and a good one, then checks that the studio draws the uploaded model in the chosen colour. Until now, nothing had exercised the model path.

## 2026-12-03: Speed, SEO and accessibility check (Lighthouse, mobile)

Measured with Lighthouse 12 in its mobile mode (a mid-range phone on slow 4G) against the production build, with the real catalogue running locally. Results after the fixes below:

| Page                   | Performance | Accessibility | Best practices | SEO |
| ---------------------- | ----------- | ------------- | -------------- | --- |
| `/`                    | 95          | 100           | 100            | 100 |
| `/shop`                | 94          | 100           | 100            | 100 |
| `/shop/t-shirt`        | 89–95       | 100           | 100            | 100 |
| `/p/t-shirt/afrobeats` | 94          | 100           | 100            | 100 |
| `/themes/africa`       | 96          | 100           | 100            | 100 |
| `/studio`              | 74          | 100           | 100            | 100 |

Layout shift is 0 on every page. One run of `/shop/t-shirt` showed 1.7 s of blocking time; three re-runs gave 60–100 ms, so that was noise.

- **Page metadata is rendered in `<head>` for every visitor** (`htmlLimitedBots: /.*/`). Before, Next streamed title, description and canonical into the body, which only crawlers that run JavaScript read. Link previews and simpler crawlers would have missed them on all 2,000 product pages. Cost: the server now renders the whole page before sending, about 15–35 ms to first byte warm and up to 250 ms on the first hit, because the catalogue reads are cached. Missing products still answer 200 with `noindex`.
- **The footer no longer jumps** when page content streams in: `<main>` is at least one screen tall. Layout shift on the product page was 0.11 and in the studio 0.28; both are now 0. The 3D preview's loading placeholder is the same square as the preview.
- **Listing pages have a screen-reader `<h2>`** ("Products") above the product grid, so headings don't skip from h1 to the cards' h3.
- **The studio's 3D preview loads when it nears the screen**, or on add-to-cart, so cart pictures are still 3D. Spinning pauses while it's off-screen, which saves phone battery. The studio's remaining blocking time (about 1 s) is three.js itself (1 MB). On Lighthouse's phone screen the preview starts at the bottom edge, so it still loads at once there. We accept this cost of the 3D preview; the pages that matter for search score 89–96.
- **The studio on phones (decided 2026-12-03): a live thumbnail.** The editor is about 500 px down the page, but the text box and layer controls are 2,000–2,400 px down. Once the editor scrolls out of view and the side being edited has something on it, a small live copy of that side floats at the top right (below the `lg` breakpoint only). Tapping it scrolls back to the editor. It is drawn from the same clean render as the 3D textures. Chosen over reordering the page because the editor would still scroll away.

## 2026-12-03: Running the shop locally

- **`htmlLimitedBots` applies to production builds only.** With it, `next dev` (16.4) logged a false "did not produce a static shell" error on catalogue pages. Production builds, which the tests, staging and the live shop use, keep metadata in `<head>`.
- **`pnpm dev:pay`** pays a test order made on the fake payment page. It sends the same signed `checkout.session.completed` webhook Stripe would, so orders are still created only by the webhook (rule 5.2). It refuses to run with `NODE_ENV=production` and needs a local `STRIPE_WEBHOOK_SECRET`.
- **The README's local setup was checked on a fresh database.** It now says `AUTH_SECRET` is required (staff sign-in fails without it). It also explains how to create the first staff account, where dev files and emails go, and how to import the real catalogue.
