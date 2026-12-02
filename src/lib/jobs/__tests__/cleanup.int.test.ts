/**
 * Nightly cleanup against a real database (TEST_DATABASE_URL, migrated + seeded).
 * Runs "in the future" so only this test's old rows qualify alongside any leftovers.
 */
import { randomBytes } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { runCleanup } from "../cleanup";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("nightly cleanup (database)", () => {
  let db: PrismaClient;
  const deleted: string[] = [];
  const storage = { delete: async (key: string) => void deleted.push(key) };
  const hex = () => randomBytes(6).toString("hex");
  const old = new Date("2026-01-01T00:00:00Z");
  const now = new Date("2026-03-01T00:00:00Z");

  beforeAll(async () => {
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  });
  afterAll(async () => {
    await db?.$disconnect();
  });

  async function design(createdAt: Date) {
    const tee = await db.garment.findUniqueOrThrow({ where: { code: "TSHIRT" } });
    const colour = await db.colour.findFirstOrThrow({ where: { code: "WHITE" } });
    const id = `cclean${hex()}`;
    const upload = await db.upload.create({
      data: {
        r2Key: `uploads/clean/${hex()}.png`,
        originalName: "a.png",
        mimeType: "image/png",
        status: "READY",
        createdAt,
      },
    });
    await db.customisation.create({
      data: {
        id,
        garmentId: tee.id,
        colourId: colour.id,
        createdAt,
        uploads: { connect: { id: upload.id } },
        sides: {
          create: {
            side: "FRONT",
            fabricJson: {},
            layers: [],
            previewUrl: `/api/storage/local/previews/${id}/front.png`,
          },
        },
      },
    });
    return { id, upload };
  }

  it("removes abandoned designs, uploads and expired carts, but never what an order or a live checkout uses", async () => {
    const variant = await db.garmentVariant.findFirstOrThrow({ where: { garment: { code: "TSHIRT" } } });
    const abandoned = await design(old);
    const inOrder = await design(old);
    const inCheckout = await design(old);
    const fresh = await design(new Date(now.getTime() - 86_400_000));
    const strayUpload = await db.upload.create({
      data: {
        r2Key: `uploads/clean/${hex()}.png`,
        originalName: "b.png",
        mimeType: "image/png",
        status: "PENDING",
        createdAt: old,
      },
    });
    const expiredCart = await db.cart.create({ data: { id: `kclean${hex()}`, expiresAt: old } });

    await db.order.create({
      data: {
        number: `OP-2099-${hex()}`,
        viewToken: randomBytes(24).toString("hex"),
        email: "c@example.com",
        name: "C",
        fulfilment: "PICKUP",
        subtotalRappen: 1,
        shippingRappen: 0,
        vatRappen: 0,
        totalRappen: 1,
        vatRateBasisPoints: 810,
        vatRegistered: false,
        shippingRateName: "Pickup",
        paidAt: old,
        items: {
          create: {
            sku: "X",
            garmentName: "T-Shirt",
            colourName: "White",
            sizeCode: "M",
            quantity: 1,
            unitPriceRappen: 1,
            lineTotalRappen: 1,
            variantId: variant.id,
            customisationId: inOrder.id,
          },
        },
      },
    });
    await db.checkoutAttempt.create({
      data: {
        stripeCheckoutSessionId: `cs_clean_${hex()}`,
        snapshot: { lines: [{ customisationId: inCheckout.id }] },
        totalRappen: 1,
        termsAcceptedAt: now,
        createdAt: new Date(now.getTime() - 3_600_000),
      },
    });

    const result = await runCleanup(db, storage, { now });
    expect(result.carts).toBeGreaterThanOrEqual(1);
    expect(await db.cart.findUnique({ where: { id: expiredCart.id } })).toBeNull();

    const exists = async (id: string) => !!(await db.customisation.findUnique({ where: { id } }));
    expect(await exists(abandoned.id)).toBe(false);
    expect(await exists(inOrder.id)).toBe(true);
    expect(await exists(inCheckout.id)).toBe(true);
    expect(await exists(fresh.id)).toBe(true);

    const uploadExists = async (id: string) => !!(await db.upload.findUnique({ where: { id } }));
    expect(await uploadExists(abandoned.upload.id)).toBe(false); // freed by its design
    expect(await uploadExists(strayUpload.id)).toBe(false);
    expect(await uploadExists(inOrder.upload.id)).toBe(true);
    expect(deleted).toEqual(
      expect.arrayContaining([
        `previews/${abandoned.id}/front.png`,
        abandoned.upload.r2Key,
        strayUpload.r2Key,
      ]),
    );
    expect(deleted.some((k) => k.includes(inOrder.id) || k === inOrder.upload.r2Key)).toBe(false);
  });
});
