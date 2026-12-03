/**
 * Idempotent seed: reference data (garments, colours, sizes, shipping, settings)
 * plus 3 themes and 5 SAMPLE designs for local dev and staging.
 * Safe to run repeatedly: everything is an upsert keyed on a natural unique field.
 *
 *   pnpm db:seed
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type PrintSide } from "../src/generated/prisma/client";
import { settingDefaults, type SettingKey } from "../src/lib/settings";

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

interface GarmentSeed {
  code: string;
  slug: string;
  name: string;
  basePriceRappen: number;
  studioEnabled: boolean;
  printAreasMm: Partial<Record<PrintSide, [width: number, height: number]>>;
}

// TODO(onepac): confirm per-garment prices. Only T-shirt (49.99) and cap (35.00) are known.
// TODO(onepac): confirm print areas for everything except the T-shirt (30 × 40 cm).
const garments: GarmentSeed[] = [
  {
    code: "TSHIRT",
    slug: "t-shirt",
    name: "T-Shirt",
    basePriceRappen: 4999,
    studioEnabled: true,
    printAreasMm: { FRONT: [300, 400], BACK: [300, 400] },
  },
  {
    code: "HOODIEF",
    slug: "hoodie-front",
    name: "Hoodie (front print)",
    basePriceRappen: 6999,
    studioEnabled: false,
    printAreasMm: { FRONT: [300, 300] },
  },
  {
    code: "HOODIEB",
    slug: "hoodie-back",
    name: "Hoodie (back print)",
    basePriceRappen: 6999,
    studioEnabled: false,
    printAreasMm: { BACK: [300, 400] },
  },
  {
    code: "SWEAT",
    slug: "sweatshirt",
    name: "Sweatshirt",
    basePriceRappen: 5999,
    studioEnabled: false,
    printAreasMm: { FRONT: [300, 400], BACK: [300, 400] },
  },
  {
    code: "SLEEVELESS",
    slug: "sleeveless",
    name: "Sleeveless",
    basePriceRappen: 3999, // the live shop's price (snapshot 2026-12-01)
    studioEnabled: false,
    printAreasMm: { FRONT: [300, 400], BACK: [300, 400] },
  },
  {
    code: "CAP",
    slug: "cap",
    name: "Cap",
    basePriceRappen: 3500,
    studioEnabled: false,
    printAreasMm: { FRONT: [100, 60] },
  },
];

// Names match current stock (CLAUDE.md section 4). TODO(onepac): confirm hex values against the blanks.
const colours = [
  { code: "BLACK", name: "Black", hex: "#111111" },
  { code: "BLUE", name: "Blue", hex: "#1F3A93" },
  { code: "GREEN", name: "Green", hex: "#1E5631" },
  { code: "RED", name: "Red", hex: "#B3261E" },
  { code: "WHITE", name: "White", hex: "#FFFFFF" },
  { code: "YELLOW", name: "Yellow", hex: "#F5C518" },
];

// TODO(onepac): caps are probably one-size; confirm before the cap gets its own size handling.
const sizes = ["S", "M", "L", "XL"];

const themes = [
  { slug: "africa", name: "Africa" },
  { slug: "animal", name: "Animal" },
  { slug: "city", name: "City" },
];

// SAMPLE data for development only. The real catalogue comes from scripts/migrate-woo/.
const sampleDesigns = [
  {
    number: 1,
    title: "Afro Pride",
    slug: "afro-pride",
    theme: "africa",
    tags: ["sample", "pride"],
    garments: ["TSHIRT", "HOODIEF"],
  },
  {
    number: 2,
    title: "Savanna Sunset",
    slug: "savanna-sunset",
    theme: "africa",
    tags: ["sample", "sunset"],
    garments: ["TSHIRT"],
  },
  {
    number: 3,
    title: "Lion Heart",
    slug: "lion-heart",
    theme: "animal",
    tags: ["sample", "lion"],
    garments: ["TSHIRT", "HOODIEF", "CAP"],
  },
  {
    number: 4,
    title: "Wild Fox",
    slug: "wild-fox",
    theme: "animal",
    tags: ["sample", "fox"],
    garments: ["TSHIRT"],
  },
  {
    number: 5,
    title: "Zürich Skyline",
    slug: "zurich-skyline",
    theme: "city",
    tags: ["sample", "zurich"],
    garments: ["TSHIRT", "SWEAT"],
  },
];

// TODO(onepac): carrier and real rates for CH, EU and world, plus any free-shipping threshold.
const shippingZones = [
  {
    name: "Switzerland",
    countries: ["CH", "LI"],
    rates: [
      { name: "Standard (Swiss Post)", method: "SHIPPING", priceRappen: 900, minDays: 2, maxDays: 4 },
      { name: "Pickup in Zürich", method: "PICKUP", priceRappen: 0, minDays: 1, maxDays: 3 },
    ],
  },
  {
    name: "Europe",
    countries: [
      "AT",
      "BE",
      "BG",
      "CY",
      "CZ",
      "DE",
      "DK",
      "EE",
      "ES",
      "FI",
      "FR",
      "GR",
      "HR",
      "HU",
      "IE",
      "IT",
      "LT",
      "LU",
      "LV",
      "MT",
      "NL",
      "PL",
      "PT",
      "RO",
      "SE",
      "SI",
      "SK",
      "NO",
      "GB",
    ],
    rates: [{ name: "International (EU)", method: "SHIPPING", priceRappen: 1900, minDays: 5, maxDays: 10 }],
  },
  {
    name: "Rest of world",
    countries: ["*"],
    rates: [
      { name: "International (world)", method: "SHIPPING", priceRappen: 2900, minDays: 7, maxDays: 21 },
    ],
  },
] as const;

function descriptionTemplate(name: string) {
  return `{{design}} printed on a soft, durable ${name.toLowerCase()}. Printed on demand in Zürich with DTG / DTF.`;
}

async function main() {
  // Reference data -----------------------------------------------------------
  for (const [i, g] of garments.entries()) {
    const garment = await db.garment.upsert({
      where: { code: g.code },
      update: { slug: g.slug, name: g.name, studioEnabled: g.studioEnabled, sortOrder: i },
      // Prices are only set on create so admin edits survive re-seeding.
      create: {
        code: g.code,
        slug: g.slug,
        name: g.name,
        basePriceRappen: g.basePriceRappen,
        studioEnabled: g.studioEnabled,
        sortOrder: i,
        descriptionTemplate: descriptionTemplate(g.name),
      },
    });
    for (const [side, [widthMm, heightMm]] of Object.entries(g.printAreasMm) as [
      PrintSide,
      [number, number],
    ][]) {
      await db.garmentPrintArea.upsert({
        where: { garmentId_side: { garmentId: garment.id, side } },
        update: { widthMm, heightMm },
        create: { garmentId: garment.id, side, widthMm, heightMm },
      });
    }
  }

  for (const [i, c] of colours.entries()) {
    await db.colour.upsert({
      where: { code: c.code },
      update: { name: c.name, hex: c.hex, sortOrder: i },
      create: { ...c, sortOrder: i },
    });
  }

  for (const [i, code] of sizes.entries()) {
    await db.size.upsert({ where: { code }, update: { sortOrder: i }, create: { code, sortOrder: i } });
  }

  // Variants: every garment × colour × size.
  const [allGarments, allColours, allSizes] = await Promise.all([
    db.garment.findMany(),
    db.colour.findMany(),
    db.size.findMany(),
  ]);
  const variantRows = allGarments.flatMap((g) =>
    allColours.flatMap((c) => allSizes.map((s) => ({ garmentId: g.id, colourId: c.id, sizeId: s.id }))),
  );
  const created = await db.garmentVariant.createMany({ data: variantRows, skipDuplicates: true });

  // Settings: only insert missing keys, never overwrite admin edits.
  for (const [key, value] of Object.entries(settingDefaults) as [SettingKey, unknown][]) {
    await db.setting.upsert({ where: { key }, update: {}, create: { key, value: value as never } });
  }

  // Shipping
  for (const [i, z] of shippingZones.entries()) {
    const zone = await db.shippingZone.upsert({
      where: { name: z.name },
      update: { countries: [...z.countries], sortOrder: i },
      create: { name: z.name, countries: [...z.countries], sortOrder: i },
    });
    for (const [j, r] of z.rates.entries()) {
      await db.shippingRate.upsert({
        where: { zoneId_name: { zoneId: zone.id, name: r.name } },
        update: {},
        create: { ...r, zoneId: zone.id, sortOrder: j },
      });
    }
  }

  // Sample catalogue (3 themes, 5 designs) -------------------------------------
  // On by default locally, off in production: the real catalogue comes from scripts/migrate-woo/.
  const seedSamples =
    process.env.SEED_SAMPLE_CATALOGUE !== undefined
      ? process.env.SEED_SAMPLE_CATALOGUE === "true"
      : process.env.NODE_ENV !== "production";
  if (seedSamples) {
    for (const [i, t] of themes.entries()) {
      await db.theme.upsert({
        where: { slug: t.slug },
        update: { name: t.name },
        create: { ...t, sortOrder: i },
      });
    }
    const themeIds = new Map((await db.theme.findMany()).map((t) => [t.slug, t.id]));
    const garmentIds = new Map(allGarments.map((g) => [g.code, g.id]));

    for (const d of sampleDesigns) {
      const data = { title: d.title, slug: d.slug, themeId: themeIds.get(d.theme)!, tags: d.tags };
      const design = await db.design.upsert({
        where: { number: d.number },
        update: data,
        create: { ...data, number: d.number },
      });
      for (const code of d.garments) {
        await db.listing.upsert({
          where: { designId_garmentId: { designId: design.id, garmentId: garmentIds.get(code)! } },
          update: {},
          create: { designId: design.id, garmentId: garmentIds.get(code)! },
        });
      }
    }
  }

  // Optional first admin (no password: set via the invite flow once auth exists).
  const ownerEmail = process.env.SEED_OWNER_EMAIL;
  if (ownerEmail) {
    await db.adminUser.upsert({
      where: { email: ownerEmail },
      update: {},
      create: { email: ownerEmail, name: "Owner", role: "OWNER" },
    });
  }

  const counts = {
    garments: await db.garment.count(),
    colours: await db.colour.count(),
    sizes: await db.size.count(),
    variants: await db.garmentVariant.count(),
    newVariants: created.count,
    themes: await db.theme.count(),
    designs: await db.design.count(),
    listings: await db.listing.count(),
    shippingRates: await db.shippingRate.count(),
    settings: await db.setting.count(),
  };
  console.log("Seed complete:", counts);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
