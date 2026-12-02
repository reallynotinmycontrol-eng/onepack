import { z } from "zod";
import type { PricedCart } from "@/lib/cart/pricing";

/**
 * The server-priced cart, frozen when the customer goes to pay. The webhook builds
 * the order from this (never from the browser, never by re-pricing), so what the
 * customer saw on the cart page is exactly what the order records.
 */
const rappen = z.number().int().min(0);

export const snapshotLine = z.object({
  itemId: z.string(),
  kind: z.enum(["listing", "custom"]),
  title: z.string(),
  garmentName: z.string(),
  colourName: z.string(),
  sizeCode: z.string(),
  sku: z.string(),
  quantity: z.number().int().min(1).max(99),
  unitPriceRappen: rappen,
  surchargeRappen: rappen,
  lineTotalRappen: rappen,
  lowDpi: z.boolean(),
  variantId: z.string(),
  listingId: z.string().nullable(),
  designId: z.string().nullable(),
  customisationId: z.string().nullable(),
});

export const checkoutSnapshot = z.object({
  version: z.literal(1),
  currency: z.literal("CHF"),
  country: z.string().length(2),
  lines: z.array(snapshotLine).min(1),
  subtotalRappen: rappen,
  shipping: z.object({
    rateId: z.string(),
    name: z.string(),
    method: z.enum(["SHIPPING", "PICKUP"]),
    priceRappen: rappen,
  }),
  totalRappen: rappen,
  vat: z.object({ rateBasisPoints: z.number().int(), registered: z.boolean(), includedRappen: rappen }),
  lowDpi: z.boolean(),
});

export type CheckoutSnapshot = z.infer<typeof checkoutSnapshot>;
export type SnapshotLine = z.infer<typeof snapshotLine>;

export function buildSnapshot(cart: PricedCart): CheckoutSnapshot {
  if (!cart.shipping) throw new Error("Cannot snapshot a cart without shipping");
  return checkoutSnapshot.parse({
    version: 1,
    currency: "CHF",
    country: cart.country,
    lines: cart.lines.map((l) => ({
      itemId: l.itemId,
      kind: l.kind,
      title: l.title,
      garmentName: l.garmentName,
      colourName: l.colourName,
      sizeCode: l.sizeCode,
      sku: l.sku,
      quantity: l.quantity,
      unitPriceRappen: l.unitPriceRappen,
      surchargeRappen: l.surchargeRappen,
      lineTotalRappen: l.lineTotalRappen,
      lowDpi: l.lowDpi,
      variantId: l.variantId,
      listingId: l.listingId,
      designId: l.designId,
      customisationId: l.customisationId,
    })),
    subtotalRappen: cart.subtotalRappen,
    shipping: {
      rateId: cart.shipping.id,
      name: cart.shipping.name,
      method: cart.shipping.method,
      priceRappen: cart.shipping.priceRappen,
    },
    totalRappen: cart.totalRappen,
    vat: cart.vat,
    lowDpi: cart.lowDpi,
  });
}
