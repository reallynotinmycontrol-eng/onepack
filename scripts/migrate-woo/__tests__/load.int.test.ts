/**
 * Integration test: needs a migrated + seeded Postgres in TEST_DATABASE_URL.
 * Skipped when it isn't set. It writes fixture data, so never point it at a real database.
 */
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "../db";
import { MemoryStore } from "../images";
import { applyPlan, copyPendingImages, loadCatalogueRefs } from "../load";
import { mappingSchema } from "../mapping";
import { transform, type ImportPlan } from "../transform";
import { fixtureSnapshot } from "./fixtures/snapshot";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("applyPlan (database)", () => {
  let db: Db;
  let plan: ImportPlan;

  beforeAll(async () => {
    db = createDb(url);
    // Start from a clean slate for the tables the migration writes.
    await db.listingImage.deleteMany();
    await db.redirect.deleteMany();
    await db.listing.deleteMany();
    await db.design.deleteMany();
    await db.theme.deleteMany();
    const mapping = mappingSchema.parse({
      products: { "slug:africa": { garment: "HOODIEF", design: "Afro Pride" } },
    });
    plan = transform(fixtureSnapshot, mapping, await loadCatalogueRefs(db));
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  it("imports the plan", async () => {
    const r = await applyPlan(db, plan);
    expect(r.designs).toMatchObject({ created: 5, updated: 0, newNumbers: [1, 2, 3, 4, 5] });
    expect(r.listings).toEqual({ created: 7, updated: 0 });
    expect(r.images).toEqual({ created: 10, updated: 0 });
    expect(r.redirects.created).toBe(plan.redirects.length);

    const batman = await db.design.findUniqueOrThrow({ where: { slug: "batman-night" } });
    expect(batman.hiddenForLicensing).toBe(true);
    const hoodie = await db.listing.findFirstOrThrow({
      where: { design: { slug: "afro-pride" }, garment: { code: "HOODIEF" } },
    });
    expect(hoodie.legacyWooId).toBe(102);
    expect(await db.redirect.findUnique({ where: { fromPath: "/africa" } })).toMatchObject({
      toPath: "/p/hoodie-front/afro-pride",
      source: "WOO_PRODUCT",
    });
  });

  it("is idempotent: a second run creates nothing and keeps design numbers", async () => {
    const numbers = await db.design.findMany({
      select: { slug: true, number: true },
      orderBy: { slug: "asc" },
    });
    const r = await applyPlan(db, plan);
    expect(r.designs).toMatchObject({ created: 0, updated: 5, newNumbers: [] });
    expect(r.listings.created).toBe(0);
    expect(r.images.created).toBe(0);
    expect(r.redirects).toMatchObject({ created: 0, updated: 0, unchanged: plan.redirects.length });
    expect(
      await db.design.findMany({ select: { slug: true, number: true }, orderBy: { slug: "asc" } }),
    ).toEqual(numbers);
  });

  it("never overwrites a redirect staff created by hand", async () => {
    await db.redirect.update({
      where: { fromPath: "/about-us" },
      data: { toPath: "/faq", source: "MANUAL" },
    });
    const r = await applyPlan(db, plan);
    expect(r.redirects.keptManual).toEqual(["/about-us"]);
    expect((await db.redirect.findUniqueOrThrow({ where: { fromPath: "/about-us" } })).toPath).toBe("/faq");
  });

  it("gives new designs the next free number", async () => {
    const withExtra = structuredClone(plan);
    withExtra.designs.push({ ...plan.designs[0], slug: "brand-new", title: "Brand New" });
    const r = await applyPlan(db, withExtra);
    expect(r.designs.newNumbers).toEqual([6]);
  });

  it("copies images to the store once and sets design previews", async () => {
    const jpeg = await sharp({ create: { width: 600, height: 600, channels: 3, background: "#ccc" } })
      .jpeg()
      .toBuffer();
    let downloads = 0;
    const fetchImpl = (async () => {
      downloads++;
      return new Response(new Uint8Array(jpeg));
    }) as typeof fetch;
    const store = new MemoryStore();

    const first = await copyPendingImages(db, store, { publicUrl: "https://cdn.test/", fetchImpl });
    expect(first).toMatchObject({ copied: 10, failed: [], remaining: 0 });
    expect(first.previewsSet).toBe(5); // "brand-new" has no listing of its own
    const afro = await db.design.findUniqueOrThrow({ where: { slug: "afro-pride" } });
    expect(afro.previewUrl).toMatch(/^https:\/\/cdn\.test\/catalogue\/[0-9a-f]{24}\/800\.webp$/);

    const second = await copyPendingImages(db, store, { publicUrl: "https://cdn.test", fetchImpl });
    expect(second).toMatchObject({ copied: 0, previewsSet: 0 });
    expect(downloads).toBe(10);
  });

  it("lets two listings share a photo and copies it only once", async () => {
    const shared = "https://onepac.shop/wp-content/uploads/shared-mockup.jpg";
    const withShared = structuredClone(plan);
    for (const l of withShared.listings.filter((x) => x.designSlug === "lion-heart")) {
      l.images.push({ sourceUrl: shared, alt: "shared", colourCode: null, sortOrder: 99 });
    }
    const r = await applyPlan(db, withShared);
    expect(r.images.created).toBe(2);
    expect(await db.listingImage.count({ where: { sourceUrl: shared } })).toBe(2);

    const jpeg = await sharp({ create: { width: 50, height: 50, channels: 3, background: "#000" } })
      .jpeg()
      .toBuffer();
    let downloads = 0;
    const fetchImpl = (async () => {
      downloads++;
      return new Response(new Uint8Array(jpeg));
    }) as typeof fetch;
    const result = await copyPendingImages(db, new MemoryStore(), {
      publicUrl: "https://cdn.test",
      fetchImpl,
    });
    expect([downloads, result.copied, result.remaining]).toEqual([1, 1, 0]);
  });

  it("reports listings whose Woo product disappeared", async () => {
    const smaller = { ...plan, listings: plan.listings.filter((l) => l.legacyWooId !== 110) };
    const r = await applyPlan(db, smaller);
    expect(r.staleListings).toEqual([{ designSlug: "zurich-skyline", garment: "CAP", legacyWooId: 110 }]);
  });
});
