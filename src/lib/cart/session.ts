import "server-only";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { db } from "@/lib/db";

/**
 * Guest carts (no customer accounts in v1). The cart id lives in an httpOnly
 * cookie; it is a random 96-bit id, so it can't be guessed.
 */
export const CART_COOKIE = "op_cart";
const CART_DAYS = 30;
const ID = /^k[0-9a-f]{24}$/;

/** The current cart id, if the cookie holds a valid, unexpired cart. */
export async function currentCartId(): Promise<string | null> {
  await connection(); // the expiry check reads the clock: always at request time, never in a prerender
  const id = (await cookies()).get(CART_COOKIE)?.value;
  if (!id || !ID.test(id)) return null;
  const cart = await db.cart.findFirst({
    where: { id, expiresAt: { gt: new Date() } },
    select: { id: true },
  });
  return cart?.id ?? null;
}

/** For server actions: the current cart, or a new one (sets the cookie). Extends the expiry. */
export async function ensureCart(): Promise<string> {
  const expiresAt = new Date(Date.now() + CART_DAYS * 864e5);
  const existing = await currentCartId();
  if (existing) {
    await db.cart.update({ where: { id: existing }, data: { expiresAt } });
    return existing;
  }
  const id = `k${randomBytes(12).toString("hex")}`;
  await db.cart.create({ data: { id, expiresAt } });
  (await cookies()).set(CART_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: CART_DAYS * 86_400,
  });
  return id;
}

export async function cartItemCount(): Promise<number> {
  const id = await currentCartId();
  if (!id) return 0;
  const agg = await db.cartItem.aggregate({ where: { cartId: id }, _sum: { quantity: true } });
  return agg._sum.quantity ?? 0;
}
