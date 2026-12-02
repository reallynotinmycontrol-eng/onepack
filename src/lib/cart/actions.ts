"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import {
  CartError,
  MAX_QUANTITY,
  resolveCustomisationAdd,
  resolveListingAdd,
  shippingOptionsFor,
} from "@/lib/cart/pricing";
import { currentCartId, ensureCart } from "@/lib/cart/session";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { refresh } from "next/cache";
import { headers } from "next/headers";

/**
 * Cart mutations. Each one calls refresh() so the page (and the header's cart count)
 * re-renders with the new server-priced cart (Next 16 server actions don't refresh on their own).
 * The browser sends ids and quantities only (CLAUDE.md rule 5.1);
 * prices are computed when the cart is read. Every input is validated with zod.
 */

export type CartActionState = { ok: boolean; message?: string; count?: number };

const id = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[a-z0-9]+$/i);
const quantity = z.coerce.number().int().min(1).max(MAX_QUANTITY);

async function allowed() {
  return rateLimit(`cart:${clientIp(await headers())}`, 120, 10 * 60_000);
}

function fail(err: unknown): CartActionState {
  if (err instanceof CartError) return { ok: false, message: err.message };
  if (err instanceof z.ZodError) return { ok: false, message: "Please check your choice and try again." };
  throw err;
}

async function addOrIncrement(
  cartId: string,
  where: { variantId: string; listingId?: string; customisationId?: string },
  qty: number,
) {
  const existing = await db.cartItem.findFirst({
    where: { cartId, ...where },
    select: { id: true, quantity: true },
  });
  if (existing) {
    await db.cartItem.update({
      where: { id: existing.id },
      data: { quantity: Math.min(MAX_QUANTITY, existing.quantity + qty) },
    });
  } else {
    await db.cartItem.create({ data: { cartId, ...where, quantity: qty } });
  }
  const agg = await db.cartItem.aggregate({ where: { cartId }, _sum: { quantity: true } });
  refresh(); // update the header count and any open cart view
  return agg._sum.quantity ?? 0;
}

export async function addListingToCart(_prev: CartActionState, form: FormData): Promise<CartActionState> {
  if (!(await allowed())) return { ok: false, message: "Too many requests. Please wait a moment." };
  try {
    const input = z.object({ listingId: id, variantId: id, quantity: quantity.default(1) }).parse({
      listingId: form.get("listingId"),
      variantId: form.get("variantId"),
      quantity: form.get("quantity") ?? 1,
    });
    const target = await resolveListingAdd(db, input.listingId, input.variantId);
    const count = await addOrIncrement(await ensureCart(), target, input.quantity);
    return { ok: true, message: "Added to your cart.", count };
  } catch (err) {
    return fail(err);
  }
}

export async function addCustomisationToCart(
  _prev: CartActionState,
  form: FormData,
): Promise<CartActionState> {
  if (!(await allowed())) return { ok: false, message: "Too many requests. Please wait a moment." };
  try {
    const input = z
      .object({
        customisationId: id,
        sizeCode: z.string().regex(/^[A-Z0-9]{1,5}$/),
        quantity: quantity.default(1),
      })
      .parse({
        customisationId: form.get("customisationId"),
        sizeCode: form.get("sizeCode"),
        quantity: form.get("quantity") ?? 1,
      });
    const target = await resolveCustomisationAdd(db, input.customisationId, input.sizeCode);
    const count = await addOrIncrement(await ensureCart(), target, input.quantity);
    return { ok: true, message: "Added to your cart.", count };
  } catch (err) {
    return fail(err);
  }
}

/** Plain form actions for the cart page (they work without JavaScript). */
export async function updateQuantity(form: FormData): Promise<void> {
  const cartId = await currentCartId();
  const parsed = z
    .object({ itemId: id, quantity: z.coerce.number().int().min(0).max(MAX_QUANTITY) })
    .safeParse({
      itemId: form.get("itemId"),
      quantity: form.get("quantity"),
    });
  if (!cartId || !parsed.success || !(await allowed())) return;
  const { itemId, quantity: qty } = parsed.data;
  // Scoped to this cart: an id from someone else's cart matches nothing.
  if (qty === 0) await db.cartItem.deleteMany({ where: { id: itemId, cartId } });
  else await db.cartItem.updateMany({ where: { id: itemId, cartId }, data: { quantity: qty } });
  refresh();
}

export async function removeItem(form: FormData): Promise<void> {
  const cartId = await currentCartId();
  const parsed = id.safeParse(form.get("itemId"));
  if (!cartId || !parsed.success || !(await allowed())) return;
  await db.cartItem.deleteMany({ where: { id: parsed.data, cartId } });
  refresh();
}

export async function setDelivery(form: FormData): Promise<void> {
  const cartId = await currentCartId();
  const parsed = z
    .object({ country: z.string().regex(/^[A-Z]{2}$/), shippingRateId: id.optional() })
    .safeParse({ country: form.get("country"), shippingRateId: form.get("shippingRateId") || undefined });
  if (!cartId || !parsed.success || !(await allowed())) return;
  const { country, shippingRateId } = parsed.data;
  // Only accept a rate that belongs to the chosen country's zone; otherwise fall back to the first option.
  const options = await shippingOptionsFor(db, country, 0);
  const rate = options.find((o) => o.id === shippingRateId) ?? options[0];
  await db.cart.update({ where: { id: cartId }, data: { country, shippingRateId: rate?.id ?? null } });
  refresh();
}
