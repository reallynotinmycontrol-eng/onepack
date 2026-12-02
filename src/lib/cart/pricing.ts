/**
 * Cart pricing: the ONLY place order amounts are computed (CLAUDE.md rule 5.1).
 * The browser sends ids and quantities; everything here comes from the database
 * and settings, and checkout freezes this result into the order.
 *
 * Plain functions taking a Prisma client, so they can be tested against a database.
 */
import type { PrismaClient } from "@/generated/prisma/client";
import { catalogueImage, type CatalogueImage } from "@/lib/catalogue/image";
import { listingHref, visibleListing } from "@/lib/catalogue/queries";
import { vatIncluded } from "@/lib/money";
import { parseSetting, settingDefaults, type SettingKey, type SettingValue } from "@/lib/settings";
import { buildSku } from "@/lib/sku";

type Db = PrismaClient;

export interface PricedLine {
  itemId: string;
  kind: "listing" | "custom";
  title: string;
  garmentName: string;
  colourName: string;
  colourCode: string;
  sizeCode: string;
  quantity: number;
  /** Garment base + variant delta, per unit, VAT included. */
  unitPriceRappen: number;
  /** Second print side, per unit (studio designs printed front and back). */
  surchargeRappen: number;
  lineTotalRappen: number;
  sku: string;
  href: string | null;
  image: CatalogueImage | null;
  lowDpi: boolean;
  variantId: string;
  listingId: string | null;
  designId: string | null;
  customisationId: string | null;
}

export interface ShippingOption {
  id: string;
  name: string;
  method: "SHIPPING" | "PICKUP";
  /** What the customer pays (0 when the free-shipping threshold is reached). */
  priceRappen: number;
  freeFromRappen: number | null;
  days: string | null;
}

export interface PricedCart {
  cartId: string;
  lines: PricedLine[];
  /** Lines whose product is no longer sold; kept out of the totals. */
  unavailable: { itemId: string; title: string }[];
  itemCount: number;
  subtotalRappen: number;
  country: string;
  shippingOptions: ShippingOption[];
  shipping: ShippingOption | null;
  totalRappen: number;
  vat: { rateBasisPoints: number; registered: boolean; includedRappen: number };
  lowDpi: boolean;
}

async function setting<K extends SettingKey>(db: Db, key: K): Promise<SettingValue<K>> {
  const row = await db.setting.findUnique({ where: { key } });
  if (!row) return settingDefaults[key];
  try {
    return parseSetting(key, row.value);
  } catch {
    return settingDefaults[key];
  }
}

/** Shipping options for a country: its zone's rates, else the rest-of-world zone ("*"). */
export async function shippingOptionsFor(
  db: Db,
  country: string,
  subtotalRappen: number,
): Promise<ShippingOption[]> {
  const zones = await db.shippingZone.findMany({
    orderBy: { sortOrder: "asc" },
    select: {
      countries: true,
      rates: {
        where: { active: true },
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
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
  const zone =
    zones.find((z) => z.countries.includes(country)) ?? zones.find((z) => z.countries.includes("*"));
  return (zone?.rates ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    method: r.method,
    priceRappen: r.freeFromRappen !== null && subtotalRappen >= r.freeFromRappen ? 0 : r.priceRappen,
    freeFromRappen: r.freeFromRappen,
    days: r.minDays && r.maxDays ? `${r.minDays}–${r.maxDays}` : null,
  }));
}

/** Countries customers can choose: every zone's list, plus common ones when a rest-of-world zone exists. */
export async function deliveryCountries(db: Db): Promise<string[]> {
  const zones = await db.shippingZone.findMany({ select: { countries: true } });
  const listed = zones.flatMap((z) => z.countries).filter((c) => c !== "*");
  const world = zones.some((z) => z.countries.includes("*"))
    ? ["US", "CA", "AU", "NZ", "JP", "SG", "AE", "IL", "ZA", "NG", "KE", "GH", "BR", "MX", "TR", "IN"]
    : [];
  return [...new Set(["CH", ...listed, ...world])];
}

export async function priceCart(db: Db, cartId: string): Promise<PricedCart | null> {
  const cart = await db.cart.findUnique({
    where: { id: cartId },
    select: {
      id: true,
      country: true,
      shippingRateId: true,
      items: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          quantity: true,
          variant: {
            select: {
              id: true,
              active: true,
              priceDeltaRappen: true,
              garment: {
                select: { code: true, slug: true, name: true, basePriceRappen: true, active: true },
              },
              colour: { select: { code: true, name: true, active: true } },
              size: { select: { code: true, active: true } },
            },
          },
          listing: {
            select: {
              id: true,
              active: true,
              design: {
                select: {
                  id: true,
                  number: true,
                  slug: true,
                  title: true,
                  active: true,
                  hiddenForLicensing: true,
                },
              },
              images: {
                where: { r2Key: { not: null } },
                orderBy: { sortOrder: "asc" },
                take: 1,
                select: { r2Key: true, alt: true },
              },
            },
          },
          customisation: {
            select: {
              id: true,
              lowDpiAccepted: true,
              sides: { orderBy: { side: "asc" }, select: { side: true, previewUrl: true } },
            },
          },
        },
      },
    },
  });
  if (!cart) return null;

  const surcharge = await setting(db, "pricing.secondSideSurchargeRappen");
  const lines: PricedLine[] = [];
  const unavailable: PricedCart["unavailable"] = [];

  for (const item of cart.items) {
    const v = item.variant;
    const variantOk = v.active && v.garment.active && v.colour.active && v.size.active;
    const unit = v.garment.basePriceRappen + v.priceDeltaRappen;

    if (item.listing) {
      const d = item.listing.design;
      const title = d.title;
      // Same rule as the storefront: active listing, active design, not hidden for licensing.
      const listingOk = item.listing.active && d.active && !d.hiddenForLicensing;
      if (!variantOk || !listingOk) {
        unavailable.push({ itemId: item.id, title });
        continue;
      }
      const img = item.listing.images[0];
      lines.push({
        itemId: item.id,
        kind: "listing",
        title,
        garmentName: v.garment.name,
        colourName: v.colour.name,
        colourCode: v.colour.code,
        sizeCode: v.size.code,
        quantity: item.quantity,
        unitPriceRappen: unit,
        surchargeRappen: 0,
        lineTotalRappen: unit * item.quantity,
        sku: buildSku({
          garmentCode: v.garment.code,
          designNumber: d.number,
          colourCode: v.colour.code,
          sizeCode: v.size.code,
        }),
        href: listingHref(v.garment.slug, d.slug),
        image: catalogueImage({ r2Key: img?.r2Key }, img?.alt || `${title} ${v.garment.name}`),
        lowDpi: false,
        variantId: v.id,
        listingId: item.listing.id,
        designId: d.id,
        customisationId: null,
      });
    } else if (item.customisation) {
      const c = item.customisation;
      const title = "Your design";
      if (!variantOk) {
        unavailable.push({ itemId: item.id, title });
        continue;
      }
      const extra = c.sides.length > 1 ? surcharge : 0;
      const preview = c.sides.find((s) => s.previewUrl)?.previewUrl ?? null;
      lines.push({
        itemId: item.id,
        kind: "custom",
        title,
        garmentName: v.garment.name,
        colourName: v.colour.name,
        colourCode: v.colour.code,
        sizeCode: v.size.code,
        quantity: item.quantity,
        unitPriceRappen: unit,
        surchargeRappen: extra,
        lineTotalRappen: (unit + extra) * item.quantity,
        sku: buildSku({
          garmentCode: v.garment.code,
          designNumber: null,
          colourCode: v.colour.code,
          sizeCode: v.size.code,
        }),
        href: null,
        image: preview ? { src: preview, alt: `Your ${v.garment.name.toLowerCase()} design` } : null,
        lowDpi: c.lowDpiAccepted,
        variantId: v.id,
        listingId: null,
        designId: null,
        customisationId: c.id,
      });
    }
  }

  const subtotal = lines.reduce((sum, l) => sum + l.lineTotalRappen, 0);
  const shippingOptions = lines.length ? await shippingOptionsFor(db, cart.country, subtotal) : [];
  const shipping = shippingOptions.find((o) => o.id === cart.shippingRateId) ?? shippingOptions[0] ?? null;
  const total = subtotal + (shipping?.priceRappen ?? 0);
  const [rate, registered] = await Promise.all([
    setting(db, "vat.rateBasisPoints"),
    setting(db, "vat.registered"),
  ]);

  return {
    cartId: cart.id,
    lines,
    unavailable,
    itemCount: lines.reduce((n, l) => n + l.quantity, 0),
    subtotalRappen: subtotal,
    country: cart.country,
    shippingOptions,
    shipping,
    totalRappen: total,
    vat: { rateBasisPoints: rate, registered, includedRappen: vatIncluded(total, rate, registered) },
    lowDpi: lines.some((l) => l.lowDpi),
  };
}

// ── Adding to the cart (validation shared by the server actions) ─────────────

export class CartError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const MAX_QUANTITY = 99;

/** Check a catalogue add: the variant must belong to the listing's garment and everything must be on sale. */
export async function resolveListingAdd(db: Db, listingId: string, variantId: string) {
  const listing = await db.listing.findFirst({
    where: { id: listingId, ...visibleListing },
    select: { id: true, garmentId: true },
  });
  if (!listing) throw new CartError("UNAVAILABLE", "This product is no longer available");
  const variant = await db.garmentVariant.findFirst({
    where: {
      id: variantId,
      garmentId: listing.garmentId,
      active: true,
      colour: { active: true },
      size: { active: true },
    },
    select: { id: true },
  });
  if (!variant) throw new CartError("BAD_VARIANT", "Please choose an available colour and size");
  return { listingId: listing.id, variantId: variant.id };
}

/** A studio design + a size → the matching variant (the colour comes from the design). */
export async function resolveCustomisationAdd(db: Db, customisationId: string, sizeCode: string) {
  const c = await db.customisation.findUnique({
    where: { id: customisationId },
    select: { id: true, garmentId: true, colourId: true, _count: { select: { sides: true } } },
  });
  if (!c || c._count.sides === 0) throw new CartError("UNKNOWN_DESIGN", "We couldn't find your design");
  const variant = await db.garmentVariant.findFirst({
    where: {
      garmentId: c.garmentId,
      colourId: c.colourId,
      size: { code: sizeCode, active: true },
      active: true,
    },
    select: { id: true },
  });
  if (!variant) throw new CartError("BAD_SIZE", "Please choose an available size");
  return { customisationId: c.id, variantId: variant.id };
}
