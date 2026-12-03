/**
 * Step 2b: write an import plan to the database. Idempotent: every write is an
 * upsert on a natural key, so running it again changes nothing that didn't change
 * in WooCommerce (or in mapping.json).
 *
 * Ownership: the migration owns the imported fields (titles, themes, tags,
 * licensing flag, listing descriptions/SEO, images, WOO_* redirects) until
 * go-live. It never touches prices, `active`, artwork, or redirects staff
 * created by hand (source MANUAL) unless mapping.json overrides that path.
 */
import pLimit from "p-limit";
import type { Db } from "./db";
import { copyImage, type ObjectStore } from "./images";
import type { CatalogueRefs, ImportPlan } from "./transform";
import { GARMENT_PREFERENCE } from "./transform";

export interface Counts {
  created: number;
  updated: number;
}

export interface LoadResult {
  themes: Counts;
  designs: Counts & { newNumbers: number[] };
  listings: Counts;
  images: Counts;
  redirects: Counts & { unchanged: number; keptManual: string[] };
  /** Listings that came from Woo earlier but are not in this snapshot (kept, for review). */
  staleListings: { designSlug: string; garment: string; legacyWooId: number }[];
}

const counts = (): Counts => ({ created: 0, updated: 0 });

export async function loadCatalogueRefs(db: Db): Promise<CatalogueRefs> {
  const [garments, colours, sizes] = await Promise.all([
    db.garment.findMany({
      select: { code: true, slug: true, name: true, descriptionTemplate: true, basePriceRappen: true },
    }),
    db.colour.findMany({ select: { code: true, name: true } }),
    db.size.findMany({ select: { code: true } }),
  ]);
  if (garments.length === 0) throw new Error("No garments in the database. Run `pnpm db:seed` first.");
  return { garments: garments as CatalogueRefs["garments"], colours, sizes: sizes.map((s) => s.code) };
}

export async function applyPlan(db: Db, plan: ImportPlan): Promise<LoadResult> {
  const result: LoadResult = {
    themes: counts(),
    designs: { ...counts(), newNumbers: [] },
    listings: counts(),
    images: counts(),
    redirects: { ...counts(), unchanged: 0, keptManual: [] },
    staleListings: [],
  };

  await db.$transaction(
    async (tx) => {
      const garmentId = new Map((await tx.garment.findMany()).map((g) => [g.code, g.id]));
      const colourId = new Map((await tx.colour.findMany()).map((c) => [c.code, c.id]));

      // Themes
      for (const t of plan.themes) {
        await tx.theme.updateMany({
          where: { legacyWooCategoryId: t.legacyWooCategoryId, NOT: { slug: t.slug } },
          data: { legacyWooCategoryId: null },
        });
        const existing = await tx.theme.findUnique({ where: { slug: t.slug } });
        await tx.theme.upsert({
          where: { slug: t.slug },
          create: { slug: t.slug, name: t.name, legacyWooCategoryId: t.legacyWooCategoryId },
          update: { name: t.name, legacyWooCategoryId: t.legacyWooCategoryId },
        });
        result.themes[existing ? "updated" : "created"]++;
      }
      const themeId = new Map((await tx.theme.findMany()).map((t) => [t.slug, t.id]));

      // Designs: numbers are assigned once and never change (they are part of SKUs).
      let maxNumber = (await tx.design.aggregate({ _max: { number: true } }))._max.number ?? 0;
      const designId = new Map<string, string>();
      for (const d of plan.designs) {
        const data = {
          title: d.title,
          themeId: d.themeSlug ? (themeId.get(d.themeSlug) ?? null) : null,
          tags: d.tags,
          hiddenForLicensing: d.hiddenForLicensing,
          licensingNote: d.licensingNote,
        };
        const existing = await tx.design.findUnique({ where: { slug: d.slug } });
        if (existing) {
          await tx.design.update({ where: { id: existing.id }, data });
          designId.set(d.slug, existing.id);
          result.designs.updated++;
        } else {
          const created = await tx.design.create({ data: { ...data, slug: d.slug, number: ++maxNumber } });
          designId.set(d.slug, created.id);
          result.designs.created++;
          result.designs.newNumbers.push(created.number);
        }
      }

      // Listings + images
      for (const l of plan.listings) {
        const dId = designId.get(l.designSlug)!;
        const gId = garmentId.get(l.garmentCode);
        if (!gId) throw new Error(`Garment ${l.garmentCode} missing in the database`);
        // legacyWooId is unique: release it if a different listing held it in an earlier run.
        await tx.listing.updateMany({
          where: { legacyWooId: l.legacyWooId, NOT: { designId: dId, garmentId: gId } },
          data: { legacyWooId: null },
        });
        const fields = {
          legacyWooId: l.legacyWooId,
          legacyUrl: l.legacyUrl,
          description: l.description,
          seoTitle: l.seoTitle,
          seoDescription: l.seoDescription,
        };
        const existing = await tx.listing.findUnique({
          where: { designId_garmentId: { designId: dId, garmentId: gId } },
        });
        const listing = await tx.listing.upsert({
          where: { designId_garmentId: { designId: dId, garmentId: gId } },
          create: { designId: dId, garmentId: gId, ...fields },
          update: fields,
        });
        result.listings[existing ? "updated" : "created"]++;

        for (const img of l.images) {
          const data = {
            listingId: listing.id,
            colourId: img.colourCode ? (colourId.get(img.colourCode) ?? null) : null,
            alt: img.alt,
            sortOrder: img.sortOrder,
          };
          const key = { listingId_sourceUrl: { listingId: listing.id, sourceUrl: img.sourceUrl } };
          const had = await tx.listingImage.findUnique({ where: key, select: { id: true } });
          await tx.listingImage.upsert({
            where: key,
            create: { sourceUrl: img.sourceUrl, ...data },
            update: data,
          });
          result.images[had ? "updated" : "created"]++;
        }
      }

      // Redirects
      const existingRedirects = new Map(
        (
          await tx.redirect.findMany({ where: { fromPath: { in: plan.redirects.map((r) => r.fromPath) } } })
        ).map((r) => [r.fromPath, r]),
      );
      for (const r of plan.redirects) {
        const current = existingRedirects.get(r.fromPath);
        if (current?.source === "MANUAL" && r.source !== "MANUAL" && current.toPath !== r.toPath) {
          result.redirects.keptManual.push(r.fromPath);
          continue;
        }
        if (
          current &&
          current.toPath === r.toPath &&
          current.source === r.source &&
          current.statusCode === 301
        ) {
          result.redirects.unchanged++;
          continue;
        }
        await tx.redirect.upsert({
          where: { fromPath: r.fromPath },
          create: { fromPath: r.fromPath, toPath: r.toPath, source: r.source, statusCode: 301 },
          update: { toPath: r.toPath, source: r.source, statusCode: 301 },
        });
        result.redirects[current ? "updated" : "created"]++;
      }

      // Listings imported earlier whose Woo product has disappeared.
      const plannedIds = new Set(plan.listings.map((l) => l.legacyWooId));
      const stale = await tx.listing.findMany({
        where: { legacyWooId: { not: null } },
        select: {
          legacyWooId: true,
          design: { select: { slug: true } },
          garment: { select: { code: true } },
        },
      });
      result.staleListings = stale
        .filter((s) => !plannedIds.has(s.legacyWooId!))
        .map((s) => ({ designSlug: s.design.slug, garment: s.garment.code, legacyWooId: s.legacyWooId! }));
    },
    { timeout: 10 * 60_000, maxWait: 10_000 },
  );

  return result;
}

export interface ImageRunResult {
  copied: number;
  failed: { sourceUrl: string; error: string }[];
  previewsSet: number;
  remaining: number;
}

/**
 * Step 3: copy every image that has no R2 copy yet, then fill in missing design
 * previews. Safe to interrupt and re-run: finished images are skipped.
 */
export async function copyPendingImages(
  db: Db,
  store: ObjectStore,
  opts: { publicUrl: string; concurrency?: number; fetchImpl?: typeof fetch; log?: (m: string) => void },
): Promise<ImageRunResult> {
  const log = opts.log ?? (() => {});
  const pending = await db.listingImage.findMany({ where: { r2Key: null }, select: { sourceUrl: true } });
  const urls = [...new Set(pending.map((p) => p.sourceUrl))];
  const limit = pLimit(opts.concurrency ?? 4);
  const result: ImageRunResult = { copied: 0, failed: [], previewsSet: 0, remaining: 0 };

  // One download per source URL, even when several listings use the same photo.
  await Promise.all(
    urls.map((sourceUrl) =>
      limit(async () => {
        try {
          const done = await db.listingImage.findFirst({
            where: { sourceUrl, r2Key: { not: null } },
            select: { r2Key: true, width: true, height: true },
          });
          const stored = done ?? (await copyImage(sourceUrl, store, opts.fetchImpl));
          await db.listingImage.updateMany({ where: { sourceUrl, r2Key: null }, data: stored });
          if (!done && ++result.copied % 50 === 0) log(`  ${result.copied}/${urls.length} images`);
        } catch (err) {
          result.failed.push({ sourceUrl, error: (err as Error).message });
        }
      }),
    ),
  );

  // Design preview = first image of the preferred garment's listing.
  const designs = await db.design.findMany({
    where: { previewUrl: null },
    select: {
      id: true,
      listings: {
        select: {
          garment: { select: { code: true } },
          images: { where: { r2Key: { not: null } }, orderBy: { sortOrder: "asc" }, take: 1 },
        },
      },
    },
  });
  const base = opts.publicUrl.replace(/\/+$/, "");
  for (const d of designs) {
    const listing = GARMENT_PREFERENCE.map((code) => d.listings.find((l) => l.garment.code === code)).find(
      (l) => l?.images.length,
    );
    if (!listing) continue;
    await db.design.update({
      where: { id: d.id },
      data: { previewUrl: `${base}/${listing.images[0].r2Key}/800.webp` },
    });
    result.previewsSet++;
  }

  result.remaining = await db.listingImage.count({ where: { r2Key: null } });
  return result;
}
