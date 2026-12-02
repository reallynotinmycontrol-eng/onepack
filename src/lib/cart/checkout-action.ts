"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { t } from "@/content/strings";
import { CheckoutError, createCheckout } from "@/lib/checkout/create";
import { getGateway } from "@/lib/checkout/gateway";
import { currentCartId } from "@/lib/cart/session";
import { db } from "@/lib/db";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export type CheckoutState = { message?: string };

/** Re-prices the cart, freezes it and sends the customer to Stripe. Orders come only from the webhook. */
export async function startCheckout(_prev: CheckoutState, form: FormData): Promise<CheckoutState> {
  if (!rateLimit(`checkout:${clientIp(await headers())}`, 20, 10 * 60_000)) {
    return { message: "Too many attempts. Please wait a few minutes." };
  }
  const gateway = getGateway();
  if (!gateway) return { message: t.checkout.paymentsOff };
  const cartId = await currentCartId();
  if (!cartId) return { message: t.cart.empty };

  let url: string;
  try {
    ({ url } = await createCheckout(db, gateway, {
      cartId,
      termsAccepted: form.get("terms") === "on",
      siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
    }));
  } catch (err) {
    if (err instanceof CheckoutError) return { message: err.message };
    console.error("checkout failed", err);
    return { message: "We couldn't start the payment. Please try again." };
  }
  redirect(url); // outside the try: redirect() works by throwing
}
