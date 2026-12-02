/**
 * Checkout + webhook against a real database (TEST_DATABASE_URL, migrated + seeded; wiped here).
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { CheckoutError, createCheckout } from "../create";
import type { SessionParams } from "../stripe-params";
import { handleStripeEvent } from "../webhook";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("checkout and webhook (database)", () => {
  let db: PrismaClient;
  let listingId: string;
  let variantId: string;
  const sessions: { params: SessionParams; key: string }[] = [];
  let n = 0;
  const gateway = {
    async createSession(params: SessionParams, key: string) {
      sessions.push({ params, key });
      const id = `cs_test_${++n}_${Date.now()}`;
      return { id, url: `https://checkout.stripe.test/${id}` };
    },
  };
  const site = "https://onepac.shop";

  async function newCart(quantity = 2) {
    const cart = await db.cart.create({
      data: { id: `k${Date.now()}${n++}`, expiresAt: new Date(Date.now() + 864e5) },
    });
    await db.cartItem.create({ data: { cartId: cart.id, listingId, variantId, quantity } });
    return cart.id;
  }

  const event = (id: string, type: string, session: Record<string, unknown>) => ({
    id,
    type,
    data: { object: session },
  });
  const paidSession = (sessionId: string, amount: number) => ({
    id: sessionId,
    payment_status: "paid",
    amount_total: amount,
    currency: "chf",
    payment_intent: `pi_${sessionId}`,
    customer_details: { email: "anna@example.com", name: "Anna Muster", phone: null },
    collected_information: {
      shipping_details: {
        name: "Anna Muster",
        address: { line1: "Langstrasse 1", line2: null, postal_code: "8004", city: "Zürich", country: "CH" },
      },
    },
  });

  beforeAll(async () => {
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    await db.orderItem.deleteMany();
    await db.order.deleteMany();
    await db.checkoutAttempt.deleteMany();
    await db.stripeEvent.deleteMany();
    await db.cartItem.deleteMany();
    await db.cart.deleteMany();
    await db.listingImage.deleteMany();
    await db.listing.deleteMany();
    await db.design.deleteMany();
    const tee = await db.garment.findUniqueOrThrow({ where: { code: "TSHIRT" } });
    await db.garmentVariant.updateMany({
      where: { garmentId: tee.id },
      data: { priceDeltaRappen: 0, active: true },
    });
    const design = await db.design.create({ data: { number: 7, slug: "lion-heart", title: "Lion Heart" } });
    listingId = (await db.listing.create({ data: { designId: design.id, garmentId: tee.id } })).id;
    variantId = (
      await db.garmentVariant.findFirstOrThrow({
        where: { garmentId: tee.id, colour: { code: "WHITE" }, size: { code: "S" } },
      })
    ).id;
  });

  beforeEach(() => {
    sessions.length = 0;
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  it("refuses to start without accepted terms or items", async () => {
    const cartId = await newCart();
    await expect(
      createCheckout(db, gateway, { cartId, termsAccepted: false, siteUrl: site }),
    ).rejects.toMatchObject({ code: "TERMS" });
    const empty = await db.cart.create({
      data: { id: `kempty${n++}`, expiresAt: new Date(Date.now() + 864e5) },
    });
    await expect(
      createCheckout(db, gateway, { cartId: empty.id, termsAccepted: true, siteUrl: site }),
    ).rejects.toBeInstanceOf(CheckoutError);
    expect(sessions).toHaveLength(0);
  });

  it("freezes the server-priced cart and creates a Stripe session for exactly that total", async () => {
    const cartId = await newCart(2);
    const { url: payUrl, attemptId } = await createCheckout(db, gateway, {
      cartId,
      termsAccepted: true,
      siteUrl: site,
    });
    expect(payUrl).toMatch(/^https:\/\/checkout\.stripe\.test\//);
    expect(sessions[0].key).toBe(attemptId); // idempotency key
    const attempt = await db.checkoutAttempt.findUniqueOrThrow({ where: { id: attemptId } });
    expect(attempt).toMatchObject({ status: "OPEN", totalRappen: 2 * 4999 + 900, cartId });
    expect(sessions[0].params.line_items[0].price_data.unit_amount).toBe(4999);
  });

  it("creates exactly one paid order from the snapshot, then empties the cart", async () => {
    const cartId = await newCart(2);
    const { attemptId } = await createCheckout(db, gateway, { cartId, termsAccepted: true, siteUrl: site });
    const { stripeCheckoutSessionId: sid } = await db.checkoutAttempt.findUniqueOrThrow({
      where: { id: attemptId },
    });

    // Prices change after checkout started: the order still records what the customer saw.
    await db.garment.update({ where: { code: "TSHIRT" }, data: { basePriceRappen: 9999 } });
    try {
      const result = await handleStripeEvent(
        db,
        event("evt_paid_1", "checkout.session.completed", paidSession(sid, 10_898)),
      );
      expect(result).toMatchObject({
        status: "order_created",
        number: expect.stringMatching(/^OP-\d{4}-\d{5}$/),
      });
      const order = await db.order.findFirstOrThrow({
        where: { checkoutAttemptId: attemptId },
        include: { items: true },
      });
      expect(order).toMatchObject({
        status: "PAID",
        email: "anna@example.com",
        name: "Anna Muster",
        shipCity: "Zürich",
        fulfilment: "SHIPPING",
        subtotalRappen: 9998,
        shippingRappen: 900,
        totalRappen: 10_898,
        internalNote: null,
        stripePaymentIntentId: `pi_${sid}`,
      });
      expect(order.viewToken).toMatch(/^[0-9a-f]{48}$/);
      expect(order.items.map((i) => [i.sku, i.designTitle, i.quantity, i.unitPriceRappen])).toEqual([
        ["OP-TSHIRT-007-WHITE-S", "Lion Heart", 2, 4999],
      ]);
      expect(await db.cartItem.count({ where: { cartId } })).toBe(0);
      expect((await db.checkoutAttempt.findUniqueOrThrow({ where: { id: attemptId } })).status).toBe(
        "COMPLETED",
      );

      // Stripe re-delivers the same event, and also sends async_payment_succeeded: still one order.
      expect(
        await handleStripeEvent(
          db,
          event("evt_paid_1", "checkout.session.completed", paidSession(sid, 10_898)),
        ),
      ).toEqual({ status: "duplicate" });
      expect(
        await handleStripeEvent(
          db,
          event("evt_paid_2", "checkout.session.async_payment_succeeded", paidSession(sid, 10_898)),
        ),
      ).toEqual({ status: "already_fulfilled" });
      expect(await db.order.count({ where: { checkoutAttemptId: attemptId } })).toBe(1);
    } finally {
      await db.garment.update({ where: { code: "TSHIRT" }, data: { basePriceRappen: 4999 } });
    }
  });

  it("handles the same event arriving twice at the same moment", async () => {
    const cartId = await newCart(1);
    const { attemptId } = await createCheckout(db, gateway, { cartId, termsAccepted: true, siteUrl: site });
    const { stripeCheckoutSessionId: sid } = await db.checkoutAttempt.findUniqueOrThrow({
      where: { id: attemptId },
    });
    const e = event("evt_race", "checkout.session.completed", paidSession(sid, 5899));
    const results = await Promise.all([handleStripeEvent(db, e), handleStripeEvent(db, e)]);
    expect(results.map((r) => r.status).sort()).toEqual(["duplicate", "order_created"]);
    expect(await db.order.count({ where: { checkoutAttemptId: attemptId } })).toBe(1);
  });

  it("waits for delayed payment methods, and closes expired sessions without an order", async () => {
    const cartId = await newCart(1);
    const { attemptId } = await createCheckout(db, gateway, { cartId, termsAccepted: true, siteUrl: site });
    const { stripeCheckoutSessionId: sid } = await db.checkoutAttempt.findUniqueOrThrow({
      where: { id: attemptId },
    });
    const unpaid = { ...paidSession(sid, 5899), payment_status: "unpaid" };
    expect(await handleStripeEvent(db, event("evt_u1", "checkout.session.completed", unpaid))).toEqual({
      status: "awaiting_payment",
    });
    expect(await db.cartItem.count({ where: { cartId } })).toBe(1); // nothing bought yet
    expect(
      (
        await handleStripeEvent(
          db,
          event("evt_u2", "checkout.session.async_payment_succeeded", paidSession(sid, 5899)),
        )
      ).status,
    ).toBe("order_created");

    const cart2 = await newCart(1);
    const second = await createCheckout(db, gateway, { cartId: cart2, termsAccepted: true, siteUrl: site });
    const sid2 = (await db.checkoutAttempt.findUniqueOrThrow({ where: { id: second.attemptId } }))
      .stripeCheckoutSessionId;
    expect(
      await handleStripeEvent(
        db,
        event("evt_x", "checkout.session.expired", { id: sid2, payment_status: "unpaid" }),
      ),
    ).toEqual({ status: "closed" });
    expect((await db.checkoutAttempt.findUniqueOrThrow({ where: { id: second.attemptId } })).status).toBe(
      "EXPIRED",
    );
    expect(await db.order.count({ where: { checkoutAttemptId: second.attemptId } })).toBe(0);
  });

  it("flags an order when Stripe charged a different amount", async () => {
    const cartId = await newCart(1);
    const { attemptId } = await createCheckout(db, gateway, { cartId, termsAccepted: true, siteUrl: site });
    const { stripeCheckoutSessionId: sid } = await db.checkoutAttempt.findUniqueOrThrow({
      where: { id: attemptId },
    });
    await handleStripeEvent(db, event("evt_mismatch", "checkout.session.completed", paidSession(sid, 100)));
    const order = await db.order.findFirstOrThrow({ where: { checkoutAttemptId: attemptId } });
    expect(order.internalNote).toContain("CHECK PAYMENT");
  });

  it("ignores events it doesn't handle and sessions it doesn't know", async () => {
    expect(await handleStripeEvent(db, event("evt_other", "customer.created", {}))).toEqual({
      status: "ignored",
    });
    expect(
      await handleStripeEvent(
        db,
        event("evt_ghost", "checkout.session.completed", paidSession("cs_unknown", 1)),
      ),
    ).toEqual({ status: "unknown_session" });
  });
});
