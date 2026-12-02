/**
 * Catalogue read queries. Plain functions taking a Prisma client so they can be
 * tested against a real database; pages use the cached wrappers in ./index.ts.
 *
 * Visibility is decided here and only here: a design is public when it is
 * active, not hidden for licensing, and has at least one active listing on an
 * active garment.
 */
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { priceRange } from "@/lib/pricing";
import { catalogueImage, type CatalogueImage } from "./image";
import type { Sort } from "./params";

type Db = PrismaClient;

/** Garment shown when a design is represented by a single card (T-shirt first). */
const GARMENT_PREFERENCE = ["TSHIRT", "HOODIEF", "SWEAT", "SLEEVELESS", "HOODIEB", "CAP"];

export const visibleDesign = { active: true, hiddenForLicensing: false } satisfies Prisma.DesignWhereInput;
export const visibleListing = {
  active: true,
  garment: { active: true },
  design: visibleDesign,
} satisfies Prisma.ListingWhereInput;

// ── DTOs (plain, serialisable) ──────────────────────────────────────────────

export interface GarmentSummary {
  code: string;
  slug: string;
  name: string;
  listingCount: number;
  fromRappen: number;
}

export interface ThemeSummary {
  slug: string;
  name: string;
  description: string | null;
  designCount: number;
}

export interface ProductCardData {
  href: string;
  title: string;
  garmentName: string;
  priceRappen: number;
  priceFrom: boolean;
  image: CatalogueImage | null;
  /** Other garments this design is available on (for "+2 more styles"). */
  otherGarmentCount: number;
  /** For sorting. */
  createdAt: string;
}

export interface VariantOption {
  id: string;
  colourCode: string;
  sizeCode: string;
  priceRappen: number;
}

export interface ListingDetail {
  listingId: string;
  href: string;
  design: { slug: string; title: string; number: number; tags: string[] };
  theme: { slug: string; name: string } | null;
  garment: { code: string; slug: string; name: string };
  description: string | null;
  seoTitle: string;
  seoDescription: string;
  price: { fromRappen: number; varies: boolean };
  colours: { code: string; name: string; hex: string }[];
  sizes: string[];
  variants: VariantOption[];
  images: (CatalogueImage & { colourCode: string | null })[];
  otherGarments: { slug: string; name: string; href: string }[];
}

// ── Helpers ──────────────────────────────────────────────────────────────────

export function listingHref(garmentSlug: string, designSlug: string): string {
  return `/p/${garmentSlug}/${designSlug}`;
}

/** Lowest price per garment over its active variants. One query for the whole catalogue. */
async function garmentPrices(db: Db) {
  const garments = await db.garment.findMany({
    where: { active: true },
    select: {
      id: true,
      basePriceRappen: true,
      variants: { where: { active: true }, select: { priceDeltaRappen: true } },
    },
  });
  return new Map(
    garments.map((g) => [
      g.id,
      priceRange(
        g.basePriceRappen,
        g.variants.map((v) => v.priceDeltaRappen),
      ),
    ]),
  );
}

const cardListingSelect = {
  garmentId: true,
  garment: { select: { code: true, slug: true, name: true } },
  images: {
    where: { r2Key: { not: null } },
    orderBy: { sortOrder: "asc" },
    take: 1,
    select: { r2Key: true, alt: true },
  },
} satisfies Prisma.ListingSelect;

type CardListing = Prisma.ListingGetPayload<{ select: typeof cardListingSelect }>;

function toCard(
  design: { slug: string; title: string; previewUrl: string | null; createdAt: Date },
  listing: CardListing,
  prices: Map<string, { fromRappen: number; varies: boolean }>,
  otherGarmentCount: number,
): ProductCardData {
  const price = prices.get(listing.garmentId) ?? { fromRappen: 0, varies: false };
  const alt = `${design.title} ${listing.garment.name}`;
  const img = listing.images[0];
  return {
    href: listingHref(listing.garment.slug, design.slug),
    title: design.title,
    garmentName: listing.garment.name,
    priceRappen: price.fromRappen,
    priceFrom: price.varies,
    image:
      catalogueImage({ r2Key: img?.r2Key }, img?.alt || alt) ??
      catalogueImage({ url: design.previewUrl }, alt),
    otherGarmentCount,
    createdAt: design.createdAt.toISOString(),
  };
}

export function sortCards(cards: ProductCardData[], sort: Sort): ProductCardData[] {
  const byTitle = (a: ProductCardData, b: ProductCardData) => a.title.localeCompare(b.title, "en");
  const sorted = [...cards];
  switch (sort) {
    case "name":
      return sorted.sort(byTitle);
    case "price-asc":
      return sorted.sort((a, b) => a.priceRappen - b.priceRappen || byTitle(a, b));
    case "price-desc":
      return sorted.sort((a, b) => b.priceRappen - a.priceRappen || byTitle(a, b));
    case "newest":
    default:
      return sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || byTitle(a, b));
  }
}

// ── Queries ──────────────────────────────────────────────────────────────────

export async function listGarments(db: Db): Promise<GarmentSummary[]> {
  const [garments, prices] = await Promise.all([
    db.garment.findMany({
      where: { active: true },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        code: true,
        slug: true,
        name: true,
        _count: { select: { listings: { where: visibleListing } } },
      },
    }),
    garmentPrices(db),
  ]);
  return garments
    .filter((g) => g._count.listings > 0)
    .map((g) => ({
      code: g.code,
      slug: g.slug,
      name: g.name,
      listingCount: g._count.listings,
      fromRappen: prices.get(g.id)?.fromRappen ?? 0,
    }));
}

export async function listThemes(db: Db): Promise<ThemeSummary[]> {
  const themes = await db.theme.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      slug: true,
      name: true,
      description: true,
      _count: { select: { designs: { where: { ...visibleDesign, listings: { some: visibleListing } } } } },
    },
  });
  return themes
    .filter((t) => t._count.designs > 0)
    .map((t) => ({ slug: t.slug, name: t.name, description: t.description, designCount: t._count.designs }));
}

export async function getTheme(db: Db, slug: string): Promise<ThemeSummary | null> {
  return (await listThemes(db)).find((t) => t.slug === slug) ?? null;
}

export async function getGarment(db: Db, slug: string): Promise<GarmentSummary | null> {
  return (await listGarments(db)).find((g) => g.slug === slug) ?? null;
}

/** One card per design (its preferred garment), optionally within a theme. */
export async function listDesignCards(
  db: Db,
  opts: { themeSlug?: string; sort: Sort },
): Promise<ProductCardData[]> {
  const [designs, prices] = await Promise.all([
    db.design.findMany({
      where: {
        ...visibleDesign,
        listings: { some: visibleListing },
        ...(opts.themeSlug ? { theme: { slug: opts.themeSlug } } : {}),
      },
      select: {
        slug: true,
        title: true,
        previewUrl: true,
        createdAt: true,
        listings: { where: visibleListing, select: cardListingSelect },
      },
    }),
    garmentPrices(db),
  ]);
  const cards = designs.map((d) => {
    const preferred =
      GARMENT_PREFERENCE.map((code) => d.listings.find((l) => l.garment.code === code)).find(Boolean) ??
      d.listings[0];
    return toCard(d, preferred, prices, d.listings.length - 1);
  });
  return sortCards(cards, opts.sort);
}

/** Every visible listing of one garment. */
export async function listGarmentCards(db: Db, garmentSlug: string, sort: Sort): Promise<ProductCardData[]> {
  const [listings, prices] = await Promise.all([
    db.listing.findMany({
      where: { ...visibleListing, garment: { slug: garmentSlug, active: true } },
      select: {
        ...cardListingSelect,
        design: { select: { slug: true, title: true, previewUrl: true, createdAt: true } },
      },
    }),
    garmentPrices(db),
  ]);
  return sortCards(
    listings.map((l) => toCard(l.design, l, prices, 0)),
    sort,
  );
}

export async function getListingDetail(
  db: Db,
  garmentSlug: string,
  designSlug: string,
): Promise<ListingDetail | null> {
  const listing = await db.listing.findFirst({
    where: {
      ...visibleListing,
      garment: { slug: garmentSlug, active: true },
      design: { ...visibleDesign, slug: designSlug },
    },
    select: {
      id: true,
      description: true,
      seoTitle: true,
      seoDescription: true,
      design: {
        select: {
          slug: true,
          title: true,
          number: true,
          tags: true,
          previewUrl: true,
          theme: { select: { slug: true, name: true } },
          listings: {
            where: visibleListing,
            select: { garment: { select: { code: true, slug: true, name: true, sortOrder: true } } },
          },
        },
      },
      garment: {
        select: {
          code: true,
          slug: true,
          name: true,
          basePriceRappen: true,
          variants: {
            where: { active: true, colour: { active: true }, size: { active: true } },
            select: {
              id: true,
              priceDeltaRappen: true,
              colour: { select: { code: true, name: true, hex: true, sortOrder: true } },
              size: { select: { code: true, sortOrder: true } },
            },
          },
        },
      },
      images: {
        orderBy: { sortOrder: "asc" },
        select: { r2Key: true, alt: true, colour: { select: { code: true } } },
      },
    },
  });
  if (!listing) return null;

  const { design, garment } = listing;
  const variants = garment.variants
    .sort((a, b) => a.colour.sortOrder - b.colour.sortOrder || a.size.sortOrder - b.size.sortOrder)
    .map((v) => ({
      id: v.id,
      colourCode: v.colour.code,
      sizeCode: v.size.code,
      priceRappen: garment.basePriceRappen + v.priceDeltaRappen,
    }));
  const colours = [...new Map(garment.variants.map((v) => [v.colour.code, v.colour])).values()]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(({ code, name, hex }) => ({ code, name, hex }));
  const sizes = [...new Map(garment.variants.map((v) => [v.size.code, v.size])).values()]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((s) => s.code);

  const fallbackAlt = `${design.title} ${garment.name}`;
  const images = listing.images
    .map((img) => {
      const built = catalogueImage({ r2Key: img.r2Key }, img.alt || fallbackAlt);
      return built ? { ...built, colourCode: img.colour?.code ?? null } : null;
    })
    .filter((i): i is NonNullable<typeof i> => i !== null);
  if (images.length === 0) {
    const preview = catalogueImage({ url: design.previewUrl }, fallbackAlt);
    if (preview) images.push({ ...preview, colourCode: null });
  }

  return {
    listingId: listing.id,
    href: listingHref(garment.slug, design.slug),
    design: { slug: design.slug, title: design.title, number: design.number, tags: design.tags },
    theme: design.theme,
    garment: { code: garment.code, slug: garment.slug, name: garment.name },
    description: listing.description,
    seoTitle: listing.seoTitle ?? `${design.title} ${garment.name}`,
    seoDescription:
      listing.seoDescription ?? listing.description ?? `${design.title} on a ${garment.name.toLowerCase()}.`,
    price: priceRange(
      garment.basePriceRappen,
      garment.variants.map((v) => v.priceDeltaRappen),
    ),
    colours,
    sizes,
    variants,
    images,
    otherGarments: design.listings
      .filter((l) => l.garment.slug !== garment.slug)
      .sort((a, b) => a.garment.sortOrder - b.garment.sortOrder)
      .map((l) => ({
        slug: l.garment.slug,
        name: l.garment.name,
        href: listingHref(l.garment.slug, design.slug),
      })),
  };
}

/** Cheapest shipping rate to Switzerland, for "shipping from CHF …" hints. */
export async function cheapestSwissShipping(db: Db): Promise<number | null> {
  const rate = await db.shippingRate.findFirst({
    where: { active: true, method: "SHIPPING", zone: { countries: { has: "CH" } } },
    orderBy: { priceRappen: "asc" },
    select: { priceRappen: true },
  });
  return rate?.priceRappen ?? null;
}

export interface ShippingTable {
  zone: string;
  rates: {
    name: string;
    method: "SHIPPING" | "PICKUP";
    priceRappen: number;
    freeFromRappen: number | null;
    days: string | null;
  }[];
}

export async function listShippingRates(db: Db): Promise<ShippingTable[]> {
  const zones = await db.shippingZone.findMany({
    orderBy: { sortOrder: "asc" },
    select: {
      name: true,
      rates: {
        where: { active: true },
        orderBy: { sortOrder: "asc" },
        select: {
          name: true,
          method: true,
          priceRappen: true,
          freeFromRappen: true,
          minDays: true,
          maxDays: true,
        },
      },
    },
  });
  return zones
    .filter((z) => z.rates.length > 0)
    .map((z) => ({
      zone: z.name,
      rates: z.rates.map((r) => ({
        name: r.name,
        method: r.method,
        priceRappen: r.priceRappen,
        freeFromRappen: r.freeFromRappen,
        days: r.minDays && r.maxDays ? `${r.minDays}–${r.maxDays}` : null,
      })),
    }));
}

// ── Sitemap ──────────────────────────────────────────────────────────────────

export interface SitemapListing {
  href: string;
  lastModified: string;
  image: string | null;
}

/** Every product page the shop shows, with the newest change to the listing or its design. */
export async function listSitemapListings(db: Db): Promise<SitemapListing[]> {
  const rows = await db.listing.findMany({
    where: visibleListing,
    orderBy: [{ garment: { sortOrder: "asc" } }, { design: { slug: "asc" } }],
    select: {
      updatedAt: true,
      garment: { select: { slug: true } },
      design: { select: { slug: true, title: true, updatedAt: true, previewUrl: true } },
      images: { orderBy: { sortOrder: "asc" }, take: 1, select: { r2Key: true, sourceUrl: true } },
    },
  });
  return rows.map((r) => {
    const first = r.images[0];
    const image =
      (first && catalogueImage({ r2Key: first.r2Key }, r.design.title)?.src) ??
      (r.design.previewUrl ? catalogueImage({ url: r.design.previewUrl }, r.design.title)?.src : null) ??
      null;
    return {
      href: listingHref(r.garment.slug, r.design.slug),
      lastModified: new Date(Math.max(r.updatedAt.getTime(), r.design.updatedAt.getTime())).toISOString(),
      image,
    };
  });
}
