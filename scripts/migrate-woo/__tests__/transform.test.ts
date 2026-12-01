import { describe, expect, it } from "vitest";
import { mappingSchema } from "../mapping";
import { transform, type CatalogueRefs } from "../transform";
import { fixtureRefs, fixtureSnapshot } from "./fixtures/snapshot";

const refs = fixtureRefs as unknown as CatalogueRefs;
const mapping = mappingSchema.parse({
  products: { "slug:africa": { garment: "HOODIEF", design: "Afro Pride" } },
});
const plan = transform(fixtureSnapshot, mapping, refs);
const redirect = (from: string) => plan.redirects.find((r) => r.fromPath === from)?.toPath;

describe("transform: designs and listings", () => {
  it("stores each design once and groups garments under it", () => {
    expect(plan.designs.map((d) => d.slug)).toEqual([
      "afro-pride",
      "lion-heart",
      "batman-night",
      "rock-and-roll",
      "zurich-skyline",
    ]);
    const listings = plan.listings.map((l) => `${l.designSlug}:${l.garmentCode}`).sort();
    expect(listings).toEqual([
      "afro-pride:HOODIEF",
      "afro-pride:TSHIRT",
      "batman-night:TSHIRT",
      "lion-heart:HOODIEB",
      "lion-heart:TSHIRT",
      "rock-and-roll:HOODIEF",
      "zurich-skyline:CAP",
    ]);
  });

  it("decodes HTML entities in titles", () => {
    expect(plan.designs.find((d) => d.slug === "rock-and-roll")?.title).toBe("Rock & Roll");
  });

  it("assigns themes from top-level categories, including via sub-categories", () => {
    const theme = Object.fromEntries(plan.designs.map((d) => [d.slug, d.themeSlug]));
    expect(theme).toMatchObject({
      "afro-pride": "africa",
      "lion-heart": "animal",
      "batman-night": "city",
      "rock-and-roll": "quote",
      "zurich-skyline": "city",
    });
    expect(plan.themes.map((t) => t.slug).sort()).toEqual(["africa", "animal", "city", "quote"]);
  });

  it("hides licensed brands", () => {
    expect(plan.designs.find((d) => d.slug === "batman-night")).toMatchObject({ hiddenForLicensing: true });
    expect(plan.report.hiddenForLicensing).toEqual([{ design: "Batman Night", reason: "Batman" }]);
    expect(plan.designs.filter((d) => d.hiddenForLicensing)).toHaveLength(1);
  });

  it("keeps the lowest Woo id for duplicates and reports the rest", () => {
    expect(plan.report.duplicates).toEqual([
      { garment: "TSHIRT", design: "Lion Heart", keptWooId: 104, duplicateWooIds: [105] },
    ]);
    expect(
      plan.listings.find((l) => l.designSlug === "lion-heart" && l.garmentCode === "TSHIRT")?.legacyWooId,
    ).toBe(104);
  });

  it("rewrites descriptions from the garment template (no more 'Custom Hoodie Printing' on T-shirts)", () => {
    const tee = plan.listings.find((l) => l.designSlug === "afro-pride" && l.garmentCode === "TSHIRT")!;
    expect(tee.description).toBe("Afro Pride on a soft T-shirt.");
    expect(tee.seoTitle).toBe("Afro Pride T-Shirt");
  });

  it("collects images once each, with colour codes from variations", () => {
    const tee = plan.listings.find((l) => l.designSlug === "afro-pride" && l.garmentCode === "TSHIRT")!;
    expect(tee.images.map((i) => [i.sourceUrl.split("/").pop(), i.colourCode, i.sortOrder])).toEqual([
      ["p101.jpg", null, 0],
      ["afro-black.jpg", "BLACK", 1],
      ["afro-white.jpg", "WHITE", 2],
    ]);
    expect(tee.images[2].alt).toBe("Afro Pride T-Shirt in White");
  });
});

describe("transform: redirects", () => {
  it("redirects products, including hoodie-front theme slugs", () => {
    expect(redirect("/product/afro-pride-t-shirt")).toBe("/p/t-shirt/afro-pride");
    expect(redirect("/africa")).toBe("/p/hoodie-front/afro-pride");
    expect(redirect("/product/lion-heart-t-shirt-2")).toBe("/p/t-shirt/lion-heart"); // duplicate
    expect(redirect("/product/zurich-skyline-cap")).toBe("/p/cap/zurich-skyline");
  });

  it("redirects categories to themes, garments or single-design pages", () => {
    expect(redirect("/product-category/africa")).toBe("/themes/africa");
    expect(redirect("/product-category/africa/afro-pride")).toBe("/p/t-shirt/afro-pride");
    expect(redirect("/product-category/animal/lion")).toBe("/p/t-shirt/lion-heart");
    expect(redirect("/product-category/animal/empty-sub")).toBe("/themes/animal");
    expect(redirect("/product-category/hoodies")).toBe("/shop/hoodie-front");
    expect(redirect("/product-category/uncategorized")).toBe("/shop");
    expect(redirect("/product-tag/pride")).toBe("/shop");
  });

  it("redirects known pages and skips no-op ones", () => {
    expect(redirect("/about-us")).toBe("/about");
    expect(redirect("/checkout")).toBe("/cart");
    expect(redirect("/cart")).toBeUndefined(); // same path in the new shop
    expect(redirect("/old-draft")).toBeUndefined();
  });

  it("reports what it could not map", () => {
    expect(plan.report.unmappedUrls).toEqual([
      { path: "/product/gift-card", kind: "product", reason: "title not parsed" },
      { path: "/summer-sale", kind: "page", reason: 'no mapping for page "summer-sale"' },
    ]);
    expect(plan.report.unparsedTitles.map((u) => u.id)).toEqual([108]);
  });

  it("lets manual mapping fix unmapped URLs", () => {
    const fixed = transform(
      fixtureSnapshot,
      mappingSchema.parse({
        products: {
          "slug:africa": { garment: "HOODIEF", design: "Afro Pride" },
          "108": { skip: true, redirectTo: "/shop" },
        },
        pages: { "summer-sale": "/shop" },
      }),
      refs,
    );
    expect(fixed.report.unmappedUrls).toEqual([]);
    expect(fixed.redirects.find((r) => r.fromPath === "/product/gift-card")).toMatchObject({
      toPath: "/shop",
      source: "MANUAL",
    });
  });
});

describe("transform: report", () => {
  it("counts products in and out", () => {
    expect(plan.report).toMatchObject({
      productsIn: 10,
      productsPublished: 9,
      designsOut: 5,
      listingsOut: 7,
      listingsByGarment: { TSHIRT: 3, HOODIEF: 2, HOODIEB: 1, CAP: 1 },
      imagesPlanned: 10, // the duplicate Lion Heart T-shirt contributes its photo too
    });
    expect(plan.report.productsNotPublished).toEqual([
      { id: 109, title: expect.any(String), status: "draft" },
    ]);
  });

  it("lists attribute values it cannot map, and observed prices", () => {
    expect(plan.report.unknownColours).toEqual(["Pink"]);
    expect(plan.report.unknownSizes).toEqual(["XXL"]);
    expect(plan.report.observedPricesChf).toMatchObject({
      TSHIRT: { min: 49.99, max: 49.99, products: 4 },
      HOODIEF: { min: 49.99, max: 69.9, products: 2 },
      CAP: { min: 35, max: 35, products: 1 },
    });
  });

  it("is deterministic", () => {
    expect(transform(fixtureSnapshot, mapping, refs)).toEqual(plan);
  });
});
