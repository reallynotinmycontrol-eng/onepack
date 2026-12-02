/**
 * Cart pricing against a real database (TEST_DATABASE_URL, migrated + seeded; wiped here).
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { CartError, priceCart, resolveCustomisationAdd, resolveListingAdd } from "../pricing";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("priceCart (database)", () => {
  let db: PrismaClient;
  const ids = {} as Record<string, string>;

  beforeAll(async () => {
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    await db.cartItem.deleteMany();
    await db.cart.deleteMany();
    await db.customisation.deleteMany();
    await db.listingImage.deleteMany();
    await db.listing.deleteMany();
    await db.design.deleteMany();
    await db.setting.upsert({
      where: { key: "vat.registered" },
      update: { value: true },
      create: { key: "vat.registered", value: true },
    });
    await db.setting.upsert({
      where: { key: "pricing.secondSideSurchargeRappen" },
      update: { value: 1200 },
      create: { key: "pricing.secondSideSurchargeRappen", value: 1200 },
    });
    // Free Swiss shipping from CHF 100.
    await db.shippingRate.updateMany({
      where: { name: "Standard (Swiss Post)" },
      data: { freeFromRappen: 10_000 },
    });

    const g = Object.fromEntries((await db.garment.findMany()).map((x) => [x.code, x]));
    const colour = Object.fromEntries((await db.colour.findMany()).map((x) => [x.code, x]));
    const size = Object.fromEntries((await db.size.findMany()).map((x) => [x.code, x]));
    await db.garmentVariant.updateMany({
      where: { garmentId: g.TSHIRT.id },
      data: { priceDeltaRappen: 0, active: true },
    });
    await db.garmentVariant.updateMany({
      where: { garmentId: g.TSHIRT.id, sizeId: size.XL.id },
      data: { priceDeltaRappen: 200 },
    });
    const variant = (garment: string, c: string, s: string) =>
      db.garmentVariant.findFirstOrThrow({
        where: { garmentId: g[garment].id, colourId: colour[c].id, sizeId: size[s].id },
      });

    const afro = await db.design.create({ data: { number: 1, slug: "afro-pride", title: "Afro Pride" } });
    const hidden = await db.design.create({
      data: { number: 2, slug: "batman", title: "Batman", hiddenForLicensing: true },
    });
    const tee = await db.listing.create({ data: { designId: afro.id, garmentId: g.TSHIRT.id } });
    const hiddenTee = await db.listing.create({ data: { designId: hidden.id, garmentId: g.TSHIRT.id } });
    const custom = await db.customisation.create({
      data: {
        garmentId: g.TSHIRT.id,
        colourId: colour.BLACK.id,
        lowDpiAccepted: true,
        sides: {
          create: [
            { side: "FRONT", fabricJson: {} },
            { side: "BACK", fabricJson: {} },
          ],
        },
      },
    });
    Object.assign(ids, {
      tee: tee.id,
      hiddenTee: hiddenTee.id,
      custom: custom.id,
      blackM: (await variant("TSHIRT", "BLACK", "M")).id,
      blackXL: (await variant("TSHIRT", "BLACK", "XL")).id,
      capM: (await variant("CAP", "BLACK", "M")).id,
    });

    const cart = await db.cart.create({ data: { id: "k-test", expiresAt: new Date(Date.now() + 864e5) } });
    ids.cart = cart.id;
    await db.cartItem.createMany({
      data: [
        { cartId: cart.id, listingId: tee.id, variantId: ids.blackM, quantity: 1 },
        { cartId: cart.id, customisationId: custom.id, variantId: ids.blackXL, quantity: 2 },
        { cartId: cart.id, listingId: hiddenTee.id, variantId: ids.blackM, quantity: 1 },
      ],
    });
  });

  afterAll(async () => {
    await db?.shippingRate.updateMany({
      where: { name: "Standard (Swiss Post)" },
      data: { freeFromRappen: null },
    });
    await db?.setting.update({ where: { key: "vat.registered" }, data: { value: false } });
    await db?.$disconnect();
  });

  it("prices catalogue and studio lines, with the second-side surcharge", async () => {
    const cart = (await priceCart(db, ids.cart))!;
    expect(
      cart.lines.map((l) => [
        l.kind,
        l.unitPriceRappen,
        l.surchargeRappen,
        l.quantity,
        l.lineTotalRappen,
        l.sku,
      ]),
    ).toEqual([
      ["listing", 4999, 0, 1, 4999, "OP-TSHIRT-001-BLACK-M"],
      ["custom", 5199, 1200, 2, 12_798, "OP-TSHIRT-CUSTOM-BLACK-XL"],
    ]);
    expect(cart.subtotalRappen).toBe(17_797);
    expect(cart.itemCount).toBe(3);
    expect(cart.lowDpi).toBe(true);
  });

  it("leaves products that are no longer sold out of the totals", async () => {
    const cart = (await priceCart(db, ids.cart))!;
    expect(cart.unavailable).toEqual([{ itemId: expect.any(String), title: "Batman" }]);
  });

  it("picks Swiss shipping, applies the free-shipping threshold and includes VAT", async () => {
    const cart = (await priceCart(db, ids.cart))!;
    expect(cart.country).toBe("CH");
    expect(cart.shippingOptions.map((o) => [o.name, o.priceRappen])).toEqual([
      ["Standard (Swiss Post)", 0], // subtotal ≥ CHF 100
      ["Pickup in Zürich", 0],
    ]);
    expect(cart.totalRappen).toBe(17_797);
    // 17797 × 810 / 10810 = 1333.5 → 1334
    expect(cart.vat).toEqual({ rateBasisPoints: 810, registered: true, includedRappen: 1334 });
  });

  it("falls back to rest-of-world rates and honours the chosen rate", async () => {
    await db.cart.update({ where: { id: ids.cart }, data: { country: "US" } });
    let cart = (await priceCart(db, ids.cart))!;
    expect(cart.shipping).toMatchObject({ name: "International (world)", priceRappen: 2900 });
    expect(cart.totalRappen).toBe(17_797 + 2900);

    const pickup = await db.shippingRate.findFirstOrThrow({ where: { name: "Pickup in Zürich" } });
    await db.cart.update({ where: { id: ids.cart }, data: { country: "CH", shippingRateId: pickup.id } });
    cart = (await priceCart(db, ids.cart))!;
    expect(cart.shipping?.name).toBe("Pickup in Zürich");
  });

  it("only adds variants that belong to the product, and sizes that exist", async () => {
    await expect(resolveListingAdd(db, ids.tee, ids.blackM)).resolves.toEqual({
      listingId: ids.tee,
      variantId: ids.blackM,
    });
    await expect(resolveListingAdd(db, ids.tee, ids.capM)).rejects.toBeInstanceOf(CartError); // cap variant on a T-shirt
    await expect(resolveListingAdd(db, ids.hiddenTee, ids.blackM)).rejects.toMatchObject({
      code: "UNAVAILABLE",
    });
    await expect(resolveCustomisationAdd(db, ids.custom, "XL")).resolves.toEqual({
      customisationId: ids.custom,
      variantId: ids.blackXL,
    });
    await expect(resolveCustomisationAdd(db, ids.custom, "XXL")).rejects.toMatchObject({ code: "BAD_SIZE" });
  });
});
