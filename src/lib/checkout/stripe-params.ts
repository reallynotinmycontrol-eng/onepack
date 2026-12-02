import type { CheckoutSnapshot } from "./snapshot";

/**
 * Stripe Checkout Session parameters from a snapshot. Pure, so it is unit-tested.
 * Prices are VAT-inclusive CHF amounts we computed; Stripe only collects them.
 */
export interface SessionParams {
  mode: "payment";
  currency: "chf";
  client_reference_id: string;
  metadata: Record<string, string>;
  line_items: {
    quantity: number;
    price_data: {
      currency: "chf";
      unit_amount: number;
      product_data: { name: string; description?: string };
    };
  }[];
  shipping_options: {
    shipping_rate_data: {
      type: "fixed_amount";
      display_name: string;
      fixed_amount: { amount: number; currency: "chf" };
    };
  }[];
  shipping_address_collection?: { allowed_countries: string[] };
  phone_number_collection: { enabled: boolean };
  success_url: string;
  cancel_url: string;
  expires_at: number;
  locale: "en";
}

export function toSessionParams(
  snapshot: CheckoutSnapshot,
  opts: { attemptId: string; siteUrl: string; now?: Date },
): SessionParams {
  const site = opts.siteUrl.replace(/\/+$/, "");
  const now = opts.now ?? new Date();
  const params: SessionParams = {
    mode: "payment",
    currency: "chf",
    client_reference_id: opts.attemptId,
    metadata: { checkoutAttemptId: opts.attemptId },
    line_items: snapshot.lines.map((l) => ({
      quantity: l.quantity,
      price_data: {
        currency: "chf",
        unit_amount: l.unitPriceRappen + l.surchargeRappen,
        product_data: {
          name: `${l.title} – ${l.garmentName} (${l.colourName}, ${l.sizeCode})`,
          ...(l.surchargeRappen > 0 ? { description: "Printed front and back" } : {}),
        },
      },
    })),
    shipping_options: [
      {
        shipping_rate_data: {
          type: "fixed_amount",
          display_name: snapshot.shipping.name,
          fixed_amount: { amount: snapshot.shipping.priceRappen, currency: "chf" },
        },
      },
    ],
    // The shipping price depends on the country chosen in the cart, so Stripe only accepts that country.
    ...(snapshot.shipping.method === "SHIPPING"
      ? { shipping_address_collection: { allowed_countries: [snapshot.country] } }
      : {}),
    phone_number_collection: { enabled: false },
    success_url: `${site}/order/confirm?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/cart`,
    // Stripe allows 30 minutes to 24 hours; one hour keeps prices fresh.
    expires_at: Math.floor(now.getTime() / 1000) + 60 * 60,
    locale: "en",
  };

  const stripeTotal =
    params.line_items.reduce((sum, li) => sum + li.price_data.unit_amount * li.quantity, 0) +
    snapshot.shipping.priceRappen;
  if (stripeTotal !== snapshot.totalRappen) {
    throw new Error(`Checkout total mismatch: Stripe ${stripeTotal} ≠ snapshot ${snapshot.totalRappen}`);
  }
  return params;
}
