import { describe, expect, it } from "vitest";
import type { CheckoutSnapshot } from "../snapshot";
import { toSessionParams } from "../stripe-params";

const line = (over: Partial<CheckoutSnapshot["lines"][number]> = {}): CheckoutSnapshot["lines"][number] => ({
  itemId: "i1",
  kind: "listing",
  title: "Afro Pride",
  garmentName: "T-Shirt",
  colourName: "Black",
  sizeCode: "M",
  sku: "OP-TSHIRT-001-BLACK-M",
  quantity: 2,
  unitPriceRappen: 4999,
  surchargeRappen: 0,
  lineTotalRappen: 9998,
  lowDpi: false,
  variantId: "v1",
  listingId: "l1",
  designId: "d1",
  customisationId: null,
  ...over,
});

const snapshot = (over: Partial<CheckoutSnapshot> = {}): CheckoutSnapshot => ({
  version: 1,
  currency: "CHF",
  country: "CH",
  lines: [
    line(),
    line({
      itemId: "i2",
      kind: "custom",
      title: "Your design",
      quantity: 1,
      surchargeRappen: 1200,
      lineTotalRappen: 6199,
      listingId: null,
      designId: null,
      customisationId: "c1",
    }),
  ],
  subtotalRappen: 16_197,
  shipping: { rateId: "r1", name: "Standard (Swiss Post)", method: "SHIPPING", priceRappen: 900 },
  totalRappen: 17_097,
  vat: { rateBasisPoints: 810, registered: false, includedRappen: 0 },
  lowDpi: false,
  ...over,
});

const opts = { attemptId: "a123", siteUrl: "https://onepac.shop/", now: new Date("2026-12-02T10:00:00Z") };

describe("toSessionParams", () => {
  it("charges exactly the snapshot: unit prices incl. surcharge, plus fixed shipping", () => {
    const p = toSessionParams(snapshot(), opts);
    expect(
      p.line_items.map((l) => [l.quantity, l.price_data.unit_amount, l.price_data.product_data.name]),
    ).toEqual([
      [2, 4999, "Afro Pride – T-Shirt (Black, M)"],
      [1, 6199, "Your design – T-Shirt (Black, M)"],
    ]);
    expect(p.line_items[1].price_data.product_data.description).toBe("Printed front and back");
    expect(p.shipping_options[0].shipping_rate_data.fixed_amount).toEqual({ amount: 900, currency: "chf" });
    expect(p.currency).toBe("chf");
  });

  it("links back to the attempt and to our pages", () => {
    const p = toSessionParams(snapshot(), opts);
    expect(p.client_reference_id).toBe("a123");
    expect(p.metadata).toEqual({ checkoutAttemptId: "a123" });
    expect(p.success_url).toBe("https://onepac.shop/order/confirm?session_id={CHECKOUT_SESSION_ID}");
    expect(p.cancel_url).toBe("https://onepac.shop/cart");
    expect(p.expires_at).toBe(Date.parse("2026-12-02T11:00:00Z") / 1000);
  });

  it("only accepts the country the shipping price was calculated for, and no address for pickup", () => {
    expect(toSessionParams(snapshot({ country: "DE" }), opts).shipping_address_collection).toEqual({
      allowed_countries: ["DE"],
    });
    const pickup = snapshot({
      shipping: { rateId: "r2", name: "Pickup in Zürich", method: "PICKUP", priceRappen: 0 },
      totalRappen: 16_197,
    });
    expect(toSessionParams(pickup, opts).shipping_address_collection).toBeUndefined();
  });

  it("refuses to create a session whose total differs from the snapshot", () => {
    expect(() => toSessionParams(snapshot({ totalRappen: 100 }), opts)).toThrow(/mismatch/);
  });
});
