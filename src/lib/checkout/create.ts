import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { priceCart } from "@/lib/cart/pricing";
import { buildSnapshot } from "./snapshot";
import { toSessionParams, type SessionParams } from "./stripe-params";

export class CheckoutError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

interface Gateway {
  createSession(params: SessionParams, idempotencyKey: string): Promise<{ id: string; url: string }>;
}

/**
 * Start paying: price the cart on the server, freeze it, create the hosted payment
 * page and remember which snapshot it belongs to. Nothing is ordered yet.
 */
export async function createCheckout(
  db: PrismaClient,
  gateway: Gateway,
  input: { cartId: string; termsAccepted: boolean; siteUrl: string },
): Promise<{ url: string; attemptId: string }> {
  if (!input.termsAccepted) throw new CheckoutError("TERMS", "Please accept the terms and conditions.");
  const cart = await priceCart(db, input.cartId);
  if (!cart || cart.lines.length === 0) throw new CheckoutError("EMPTY", "Your cart is empty.");
  if (!cart.shipping) throw new CheckoutError("NO_SHIPPING", "Please choose a delivery option.");

  const snapshot = buildSnapshot(cart);
  const attemptId = `a${randomBytes(12).toString("hex")}`;
  const session = await gateway.createSession(
    toSessionParams(snapshot, { attemptId, siteUrl: input.siteUrl }),
    attemptId,
  );

  await db.checkoutAttempt.create({
    data: {
      id: attemptId,
      cartId: cart.cartId,
      stripeCheckoutSessionId: session.id,
      snapshot,
      totalRappen: snapshot.totalRappen,
      termsAcceptedAt: new Date(),
    },
  });
  return { url: session.url, attemptId };
}
