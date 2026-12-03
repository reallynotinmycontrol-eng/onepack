# WooCommerce migration

Moves the old shop (onepac.shop, WooCommerce) into the new catalogue: about 2,288 Woo products become ~120 **designs**, one **listing** per design × garment, product images on R2, and a **redirect** for every old URL. Spec: CLAUDE.md section 7.

It runs in separate steps so the slow, online part (download) happens once and everything else can be re-run offline as often as needed. **Every step is idempotent**: run it again just before go-live and only the differences are written.

## Steps

```bash
pnpm migrate:woo fetch          # 1. download a snapshot → data/woo-snapshot/<date>/
pnpm migrate:woo plan           # 2. dry run: transform + report, writes nothing to the DB
pnpm migrate:woo apply          # 3. write themes, designs, listings, image rows, redirects
pnpm migrate:woo images         # 4. copy images to R2 + WebP sizes (resumable)
pnpm migrate:woo images --local # 4. (development, no R2) the same into local storage (LOCAL_STORAGE_DIR)
pnpm migrate:woo orders-csv     # 5. archive past orders as CSV (personal data; keep private)
```

All commands use the newest snapshot unless you pass `--snapshot <dir>`. Add `--strict` to `plan`/`apply` to exit non-zero while unmapped URLs or unparsed titles remain (use it for the final go-live run).

| Step        | Needs                                                                                     |
| ----------- | ----------------------------------------------------------------------------------------- |
| fetch       | `WOO_BASE_URL`, `WOO_CONSUMER_KEY`, `WOO_CONSUMER_SECRET` (a **read-only** REST key)      |
| plan, apply | `DATABASE_URL` with garments seeded (`pnpm db:seed`)                                      |
| images      | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL` |

**Behind an HTTPS proxy** (e.g. a Claude Code cloud session, where the proxy injects the key): Node's built-in `fetch` ignores `HTTPS_PROXY`, so run with `NODE_USE_ENV_PROXY=1` (Node ≥ 22.21), and set the `WOO_CONSUMER_*` variables to a placeholder such as `proxy-injected`.

Snapshots live in `data/` (git-ignored) because they contain customer data. Never commit them.

## The loop

1. `fetch` once.
2. `plan` and read `report.md` in the snapshot folder.
3. Fix what it lists in **`mapping.json`** (never in code), then `plan` again. Repeat until **Unmapped URLs = 0** and the unparsed titles are all handled.
4. `apply`, then `images`.

## How products are mapped

- **Title → garment + design.** `DTG / DTF Print On Demand T-Shirt Afro Pride` → T-shirt, "Afro Pride". Marketing prefixes are stripped, HTML entities (`&#038;`) decoded. Designs are grouped by name ignoring case, punctuation and accents.
- **Theme** = the product's top-level Woo category (sub-categories count for their parent).
- **Duplicates** (same design and garment): the lowest Woo id becomes the listing; all of them redirect to it.
- **Licensed brands** (NBA teams, Batman, Spider-Man, Superman, Harley-Davidson, Rolling Stones, Marvel, Disney, Star Wars, ...) are imported **hidden**. Allow-list confirmed ones in `mapping.json → licensing.allow` (design slugs).
- **Descriptions** are regenerated from the garment's template; the old Woo text is dropped.
- **Images**: product + variation images; variation images are tagged with their colour.

## Redirects

| Old URL                                                      | New URL                                         |
| ------------------------------------------------------------ | ----------------------------------------------- |
| product permalink                                            | `/p/<garment>/<design>`                         |
| `/product-category/<theme>`                                  | `/themes/<theme>`                               |
| `/product-category/<theme>/<design-subcategory>`             | the design's T-shirt listing (or first garment) |
| garment category (`hoodies`, ...)                            | `/shop/<garment>`                               |
| `/product-tag/<tag>`                                         | `/shop`                                         |
| known pages (about, contact, cart, checkout, impressum, ...) | the new page                                    |

Redirects staff create by hand in admin (source `MANUAL`) are never overwritten by a re-run.

## mapping.json

```jsonc
{
  "categoryBases": ["product-category"], // add "" if categories also live at /<slug>/
  "products": {
    "slug:africa": { "garment": "HOODIEF", "design": "Afro Pride" }, // hoodie-front theme slugs
    "1234": { "skip": true, "redirectTo": "/shop" }, // e.g. a gift card
  },
  "categoryThemes": { "sale": null, "afrika": "africa" },
  "garmentCategories": { "kapuzenpullover": "HOODIEF" },
  "pages": { "summer-sale": "/shop" },
  "paths": { "/old/landing-page": "/" }, // applied last, overrides everything
  "licensing": { "extraKeywords": ["Nike"], "allow": ["some-licensed-design"] },
  "colourAliases": { "Navy": "BLUE", "Grey": null },
  "sizeAliases": { "XXL": null },
}
```

## What the migration owns

Until go-live, re-running `apply` overwrites the imported fields: design titles, themes, tags, licensing flag, listing descriptions and SEO fields, image rows and `WOO_*` redirects. It never touches prices, `active`, artwork, or manual redirects. Make catalogue copy edits in admin **after** the final migration, or put them in `mapping.json`.

## Tests

Unit tests run with `pnpm test` against a synthetic snapshot (`__tests__/fixtures/snapshot.ts`). The database test (`load.int.test.ts`) runs when `TEST_DATABASE_URL` points at a migrated + seeded database that may be wiped.
