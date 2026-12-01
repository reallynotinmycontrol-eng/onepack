/**
 * Integration test for the storefront queries. Needs a migrated + seeded database in
 * TEST_DATABASE_URL (wiped by this test); skipped without it.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import {
  cheapestSwissShipping,
  getGarment,
  getListingDetail,
  listDesignCards,
  listGarmentCards,
  listGarments,
  listShippingRates,
  listThemes,
} from "../queries";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("catalogue queries (database)", () => {
  let db: PrismaClient;

  beforeAll(async () => {
    process.env.R2_PUBLIC_URL = "https://cdn.test";
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    await db.listingImage.deleteMany();
    await db.listing.deleteMany();
    await db.design.deleteMany();
    await db.theme.deleteMany();

    const g = Object.fromEntries((await db.garment.findMany()).map((x) => [x.code, x]));
    // XL T-shirts cost CHF 2 more, so T-shirts show "from".
    const xl = await db.size.findUniqueOrThrow({ where: { code: "XL" } });
    await db.garmentVariant.updateMany({
      where: { garmentId: g.TSHIRT.id },
      data: { priceDeltaRappen: 0, active: true },
    });
    await db.garmentVariant.updateMany({
      where: { garmentId: g.TSHIRT.id, sizeId: xl.id },
      data: { priceDeltaRappen: 200 },
    });
    const yellow = await db.colour.findUniqueOrThrow({ where: { code: "YELLOW" } });
    await db.garmentVariant.updateMany({
      where: { garmentId: g.TSHIRT.id, colourId: yellow.id },
      data: { active: false },
    });

    const africa = await db.theme.create({ data: { slug: "africa", name: "Africa" } });
    const city = await db.theme.create({ data: { slug: "city", name: "City" } });
    await db.theme.create({ data: { slug: "empty", name: "Empty" } });

    const design = (number: number, slug: string, themeId: string, extra = {}) =>
      db.design.create({ data: { number, slug, title: slug.replace(/-/g, " "), themeId, ...extra } });
    const afro = await design(1, "afro-pride", africa.id);
    const zurich = await design(2, "zurich-skyline", city.id);
    const batman = await design(3, "batman-night", city.id, { hiddenForLicensing: true });
    const retired = await design(4, "retired", city.id, { active: false });
    const draft = await design(5, "draft-only", city.id);

    const afroTee = await db.listing.create({
      data: { designId: afro.id, garmentId: g.TSHIRT.id, description: "Afro tee" },
    });
    await db.listing.create({ data: { designId: afro.id, garmentId: g.CAP.id } });
    await db.listing.create({ data: { designId: zurich.id, garmentId: g.CAP.id } });
    await db.listing.create({ data: { designId: batman.id, garmentId: g.TSHIRT.id } });
    await db.listing.create({ data: { designId: retired.id, garmentId: g.TSHIRT.id } });
    await db.listing.create({ data: { designId: draft.id, garmentId: g.TSHIRT.id, active: false } });

    const black = await db.colour.findUniqueOrThrow({ where: { code: "BLACK" } });
    await db.listingImage.createMany({
      data: [
        {
          listingId: afroTee.id,
          sourceUrl: "https://x/1.jpg",
          r2Key: "catalogue/one",
          alt: "Afro front",
          sortOrder: 0,
        },
        {
          listingId: afroTee.id,
          sourceUrl: "https://x/2.jpg",
          r2Key: "catalogue/two",
          alt: "",
          colourId: black.id,
          sortOrder: 1,
        },
        {
          listingId: afroTee.id,
          sourceUrl: "https://x/3.jpg",
          r2Key: null,
          alt: "not copied yet",
          sortOrder: 2,
        },
      ],
    });
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  it("shows only public designs: hides licensed, inactive and listing-less ones", async () => {
    const cards = await listDesignCards(db, { sort: "name" });
    expect(cards.map((c) => c.title)).toEqual(["afro pride", "zurich skyline"]);
  });

  it("represents a design by its T-shirt listing and counts other styles", async () => {
    const [afro] = await listDesignCards(db, { sort: "name" });
    expect(afro).toMatchObject({
      href: "/p/t-shirt/afro-pride",
      garmentName: "T-Shirt",
      priceRappen: 4999,
      priceFrom: true,
      otherGarmentCount: 1,
      image: { src: "https://cdn.test/catalogue/one/800.webp", alt: "Afro front" },
    });
  });

  it("filters by theme and lists themes with public designs only", async () => {
    expect((await listDesignCards(db, { sort: "name", themeSlug: "city" })).map((c) => c.title)).toEqual([
      "zurich skyline",
    ]);
    expect((await listThemes(db)).map((t) => [t.slug, t.designCount])).toEqual([
      ["africa", 1],
      ["city", 1],
    ]);
  });

  it("lists garments that have public listings, with their from-price", async () => {
    const garments = await listGarments(db);
    expect(garments.map((x) => [x.code, x.listingCount, x.fromRappen])).toEqual([
      ["TSHIRT", 1, 4999],
      ["CAP", 2, 3500],
    ]);
    expect(await getGarment(db, "hoodie-front")).toBeNull();
  });

  it("sorts garment listings by price and name", async () => {
    expect((await listGarmentCards(db, "cap", "name")).map((c) => c.title)).toEqual([
      "afro pride",
      "zurich skyline",
    ]);
    expect((await listGarmentCards(db, "cap", "price-desc")).every((c) => c.priceRappen === 3500)).toBe(true);
  });

  it("returns a full product detail with server-computed variant prices", async () => {
    const d = await getListingDetail(db, "t-shirt", "afro-pride");
    expect(d).not.toBeNull();
    expect(d!.price).toEqual({ fromRappen: 4999, varies: true });
    expect(d!.colours.map((c) => c.code)).toEqual(["BLACK", "BLUE", "GREEN", "RED", "WHITE"]); // yellow inactive
    expect(d!.sizes).toEqual(["S", "M", "L", "XL"]);
    expect(d!.variants.find((v) => v.colourCode === "BLACK" && v.sizeCode === "XL")?.priceRappen).toBe(5199);
    expect(d!.images.map((i) => [i.src, i.colourCode])).toEqual([
      ["https://cdn.test/catalogue/one/800.webp", null],
      ["https://cdn.test/catalogue/two/800.webp", "BLACK"],
    ]);
    expect(d!.images[1].alt).toBe("afro pride T-Shirt");
    expect(d!.otherGarments).toEqual([{ slug: "cap", name: "Cap", href: "/p/cap/afro-pride" }]);
    expect(d!.theme).toEqual({ slug: "africa", name: "Africa" });
  });

  it("returns null for hidden, inactive or unknown listings", async () => {
    expect(await getListingDetail(db, "t-shirt", "batman-night")).toBeNull();
    expect(await getListingDetail(db, "t-shirt", "retired")).toBeNull();
    expect(await getListingDetail(db, "t-shirt", "draft-only")).toBeNull();
    expect(await getListingDetail(db, "hoodie-front", "afro-pride")).toBeNull();
    expect(await getListingDetail(db, "t-shirt", "nope")).toBeNull();
  });

  it("reads shipping rates from the database", async () => {
    expect(await cheapestSwissShipping(db)).toBe(900);
    const table = await listShippingRates(db);
    expect(table[0]).toMatchObject({ zone: "Switzerland" });
    expect(table[0].rates.map((r) => r.method)).toContain("PICKUP");
  });
});
