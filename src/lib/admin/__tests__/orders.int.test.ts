/**
 * Order status changes against a real database (TEST_DATABASE_URL, migrated + seeded).
 */
import { randomBytes } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import type { EmailJob } from "@/lib/jobs/email";
import {
  boardOrders,
  changeOrderStatus,
  closedOrders,
  orderDetail,
  setInternalNote,
  type Tx,
} from "../orders";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("order workflow (database)", () => {
  let db: PrismaClient;
  let owner = { id: "", role: "OWNER" as const };
  let production = { id: "", role: "PRODUCTION" as const };
  const sent: EmailJob[] = [];
  const enqueue = async (_tx: Tx, job: EmailJob) => {
    sent.push(job);
  };

  async function order(fulfilment: "SHIPPING" | "PICKUP" = "SHIPPING") {
    return db.order.create({
      data: {
        number: `OP-2099-${randomBytes(4).toString("hex")}`,
        viewToken: randomBytes(24).toString("hex"),
        email: "anna@example.com",
        name: "Anna Workflow",
        fulfilment,
        subtotalRappen: 4999,
        shippingRappen: 900,
        vatRappen: 0,
        totalRappen: 5899,
        vatRateBasisPoints: 810,
        vatRegistered: false,
        shippingRateName: "Post",
        paidAt: new Date(),
      },
    });
  }

  beforeAll(async () => {
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    await db.order.deleteMany({ where: { number: { startsWith: "OP-2099-" } } });
    const mk = (email: string, role: "OWNER" | "PRODUCTION") =>
      db.adminUser.upsert({
        where: { email },
        update: { role, active: true },
        create: { email, name: role, role, totpEnabled: true },
      });
    owner = { id: (await mk("owner.orders@onepac.test", "OWNER")).id, role: "OWNER" };
    production = { id: (await mk("production.orders@onepac.test", "PRODUCTION")).id, role: "PRODUCTION" };
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  it("takes a delivery from Paid to Completed, emailing the customer when it ships", async () => {
    const o = await order();
    await changeOrderStatus(db, enqueue, { orderId: o.id, from: "PAID", to: "IN_PRINT" }, production);
    await changeOrderStatus(
      db,
      enqueue,
      { orderId: o.id, from: "IN_PRINT", to: "SHIPPED", trackingNumber: " 99.00.123456.78901234 " },
      production,
    );
    await changeOrderStatus(db, enqueue, { orderId: o.id, from: "SHIPPED", to: "COMPLETED" }, production);

    const after = await db.order.findUniqueOrThrow({ where: { id: o.id } });
    expect(after).toMatchObject({ status: "COMPLETED", trackingNumber: "99.00.123456.78901234" });
    expect(sent.filter((j) => j.orderId === o.id)).toEqual([
      { kind: "order-status", orderId: o.id, status: "SHIPPED" },
    ]);
    const detail = await orderDetail(db, o.number);
    expect(detail?.history.map((h) => (h.data as { to: string }).to)).toEqual([
      "IN_PRINT",
      "SHIPPED",
      "COMPLETED",
    ]);
    expect(detail?.history[0].actor?.name).toBe("PRODUCTION");
  });

  it("refuses moves that skip steps, stale moves and money moves by production staff", async () => {
    const o = await order("PICKUP");
    await expect(
      changeOrderStatus(db, enqueue, { orderId: o.id, from: "PAID", to: "COMPLETED" }, owner),
    ).rejects.toMatchObject({ code: "NOT_ALLOWED" });
    await expect(
      changeOrderStatus(db, enqueue, { orderId: o.id, from: "PAID", to: "REFUNDED" }, production),
    ).rejects.toMatchObject({ code: "NOT_ALLOWED" });
    await expect(
      changeOrderStatus(db, enqueue, { orderId: o.id, from: "PAID", to: "SHIPPED" }, owner),
    ).rejects.toMatchObject({ code: "NOT_ALLOWED" });

    // Two people click "Start printing" at once: only one wins.
    const results = await Promise.allSettled([
      changeOrderStatus(db, enqueue, { orderId: o.id, from: "PAID", to: "IN_PRINT" }, production),
      changeOrderStatus(db, enqueue, { orderId: o.id, from: "PAID", to: "IN_PRINT" }, owner),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "STALE" } });
    expect(await db.auditLog.count({ where: { entityId: o.id, action: "order.status_changed" } })).toBe(1);
  });

  it("lets the owner cancel, with the customer email", async () => {
    const o = await order("PICKUP");
    await changeOrderStatus(db, enqueue, { orderId: o.id, from: "PAID", to: "CANCELLED" }, owner);
    expect(sent.at(-1)).toEqual({ kind: "order-status", orderId: o.id, status: "CANCELLED" });
  });

  it("groups open orders on the board and finds orders by number, name or email", async () => {
    const o = await order();
    await setInternalNote(db, o.id, "  Gift wrap  ", owner.id);
    const board = await boardOrders(db, "anna workflow");
    const card = board.PAID.find((c) => c.id === o.id);
    expect(card).toMatchObject({ number: o.number, hasNote: true, pieces: 0 });
    expect(board.IN_PRINT.every((c) => c.status === "IN_PRINT")).toBe(true);
    expect((await boardOrders(db, o.number)).PAID.map((c) => c.id)).toEqual([o.id]);
    expect((await closedOrders(db, "anna workflow")).map((c) => c.status)).toEqual(
      expect.arrayContaining(["COMPLETED", "CANCELLED"]),
    );
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).internalNote).toBe("Gift wrap");
  });
});
