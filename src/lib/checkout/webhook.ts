/**
 * Stripe events → orders. The only place an order is created or marked paid
 * (CLAUDE.md rule 5.2). The route verifies the signature; this module:
 *   - records the event id first, so a re-delivered event does nothing (idempotent);
 *   - locks the checkout attempt, so two events for one payment make one order;
 *   - builds the order from the frozen snapshot and checks the amount Stripe charged.
 */
import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import { checkoutSnapshot } from "./snapshot";

const address = z
  .object({
    line1: z.string().nullish(),
    line2: z.string().nullish(),
    postal_code: z.string().nullish(),
    city: z.string().nullish(),
    country: z.string().nullish(),
  })
  .nullish();
const shippingDetails = z.object({ name: z.string().nullish(), address }).nullish();

/** The checkout session fields we read, whatever the Stripe API version adds. */
export const sessionSchema = z.object({
  id: z.string(),
  client_reference_id: z.string().nullish(),
  amount_total: z.number().int().nullish(),
  currency: z.string().nullish(),
  payment_status: z.string(),
  payment_intent: z.union([z.string(), z.object({ id: z.string() })]).nullish(),
  customer_details: z
    .object({ email: z.string().nullish(), name: z.string().nullish(), phone: z.string().nullish() })
    .nullish(),
  collected_information: z.object({ shipping_details: shippingDetails }).nullish(),
  shipping_details: shippingDetails, // older API versions
});

export const eventSchema = z.object({
  id: z.string().min(1).max(255),
  type: z.string(),
  data: z.object({ object: z.unknown() }),
});

export type WebhookResult =
  | {
      status:
        "duplicate" | "ignored" | "unknown_session" | "awaiting_payment" | "already_fulfilled" | "closed";
    }
  | { status: "order_created"; orderId: string; number: string };

type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

export interface WebhookHooks {
  /** Runs inside the order's transaction: queue jobs here so they exist exactly when the order does. */
  onOrderCreated?: (tx: Tx, order: { id: string; number: string }) => Promise<void>;
}

export async function handleStripeEvent(
  db: PrismaClient,
  rawEvent: unknown,
  hooks: WebhookHooks = {},
): Promise<WebhookResult> {
  const event = eventSchema.parse(rawEvent);
  const relevant = [
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
    "checkout.session.async_payment_failed",
    "checkout.session.expired",
  ];

  return db.$transaction(async (tx) => {
    // Idempotency on the event id: a re-delivery inserts nothing and stops here.
    const inserted = await tx.$executeRaw`
      INSERT INTO "StripeEvent" ("id", "type", "processedAt") VALUES (${event.id}, ${event.type}, now())
      ON CONFLICT ("id") DO NOTHING`;
    if (inserted === 0) return { status: "duplicate" as const };
    if (!relevant.includes(event.type)) return { status: "ignored" as const };

    const session = sessionSchema.parse(event.data.object);
    const attempt = await tx.checkoutAttempt.findUnique({ where: { stripeCheckoutSessionId: session.id } });
    if (!attempt) return { status: "unknown_session" as const };
    // One payment, possibly several events (completed + async_payment_succeeded): serialise them.
    await tx.$queryRaw`SELECT 1 FROM "CheckoutAttempt" WHERE "id" = ${attempt.id} FOR UPDATE`;
    if (await tx.order.findUnique({ where: { checkoutAttemptId: attempt.id }, select: { id: true } })) {
      return { status: "already_fulfilled" as const };
    }

    if (event.type === "checkout.session.expired" || event.type === "checkout.session.async_payment_failed") {
      await tx.checkoutAttempt.update({ where: { id: attempt.id }, data: { status: "EXPIRED" } });
      return { status: "closed" as const };
    }
    // TWINT, cards and wallets are paid at once; delayed methods arrive later as async_payment_succeeded.
    if (session.payment_status !== "paid") return { status: "awaiting_payment" as const };

    const snapshot = checkoutSnapshot.parse(attempt.snapshot);
    const paidAt = new Date();
    const [{ n }] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('order_number_seq') AS n`;
    const number = `OP-${paidAt.getUTCFullYear()}-${String(n).padStart(5, "0")}`;
    const ship = session.collected_information?.shipping_details ?? session.shipping_details ?? null;
    const customer = session.customer_details;

    const notes: string[] = [];
    if (session.amount_total !== snapshot.totalRappen || (session.currency ?? "").toLowerCase() !== "chf") {
      notes.push(
        `CHECK PAYMENT: Stripe charged ${session.amount_total ?? "?"} ${session.currency ?? "?"}, the checkout total was ${snapshot.totalRappen} chf.`,
      );
    }
    if (snapshot.lowDpi) notes.push("Low-resolution artwork accepted by the customer.");

    const order = await tx.order.create({
      data: {
        number,
        viewToken: randomBytes(24).toString("hex"),
        status: "PAID",
        checkoutAttemptId: attempt.id,
        stripePaymentIntentId:
          typeof session.payment_intent === "string"
            ? session.payment_intent
            : (session.payment_intent?.id ?? null),
        email: customer?.email ?? "",
        name: ship?.name ?? customer?.name ?? "",
        phone: customer?.phone ?? null,
        fulfilment: snapshot.shipping.method,
        shipLine1: ship?.address?.line1 ?? null,
        shipLine2: ship?.address?.line2 ?? null,
        shipPostalCode: ship?.address?.postal_code ?? null,
        shipCity: ship?.address?.city ?? null,
        shipCountry:
          ship?.address?.country ?? (snapshot.shipping.method === "PICKUP" ? "CH" : snapshot.country),
        currency: "CHF",
        subtotalRappen: snapshot.subtotalRappen,
        shippingRappen: snapshot.shipping.priceRappen,
        vatRappen: snapshot.vat.includedRappen,
        totalRappen: snapshot.totalRappen,
        vatRateBasisPoints: snapshot.vat.rateBasisPoints,
        vatRegistered: snapshot.vat.registered,
        shippingRateName: snapshot.shipping.name,
        lowDpiFlag: snapshot.lowDpi,
        internalNote: notes.join("\n") || null,
        paidAt,
        items: {
          create: snapshot.lines.map((l) => ({
            sku: l.sku,
            garmentName: l.garmentName,
            designTitle: l.kind === "listing" ? l.title : null,
            colourName: l.colourName,
            sizeCode: l.sizeCode,
            quantity: l.quantity,
            unitPriceRappen: l.unitPriceRappen,
            secondSideSurchargeRappen: l.surchargeRappen,
            lineTotalRappen: l.lineTotalRappen,
            lowDpi: l.lowDpi,
            variantId: l.variantId,
            listingId: l.listingId,
            designId: l.designId,
            customisationId: l.customisationId,
          })),
        },
      },
      select: { id: true, number: true },
    });

    await hooks.onOrderCreated?.(tx, order);
    await tx.checkoutAttempt.update({ where: { id: attempt.id }, data: { status: "COMPLETED" } });
    // Empty the cart of what was bought (items added after checkout started stay).
    if (attempt.cartId) {
      await tx.cartItem.deleteMany({
        where: { cartId: attempt.cartId, id: { in: snapshot.lines.map((l) => l.itemId) } },
      });
    }
    return { status: "order_created" as const, orderId: order.id, number: order.number };
  });
}
