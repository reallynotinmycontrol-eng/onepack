/**
 * Emails + job queue against a real database (TEST_DATABASE_URL, migrated + seeded; wiped here).
 */
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import type { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { createCheckout } from "@/lib/checkout/create";
import { handleStripeEvent } from "@/lib/checkout/webhook";
import { FileMailer } from "@/lib/mail/mailer";
import { handleEmailJob } from "../email";
import { enqueueEmail, enqueueOrderEmails } from "../enqueue";
import { getBoss, QUEUES, stopBoss } from "../queue";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("order emails (database + queue)", () => {
  let db: PrismaClient;
  let boss: PgBoss;
  let dir: string;
  let mailer: FileMailer;
  let orderId = "";
  const ctx = { siteUrl: "https://onepac.shop", adminEmail: "shop@onepac.test" };

  async function paidOrder(eventId: string, hooks = true) {
    const tee = await db.garment.findUniqueOrThrow({ where: { code: "TSHIRT" } });
    const design = await db.design.upsert({
      where: { slug: "afro-pride" },
      update: { title: "Afro Pride", active: true, hiddenForLicensing: false },
      create: { number: 1, slug: "afro-pride", title: "Afro Pride" },
    });
    const listing = await db.listing.upsert({
      where: { designId_garmentId: { designId: design.id, garmentId: tee.id } },
      update: {},
      create: { designId: design.id, garmentId: tee.id },
    });
    const variant = await db.garmentVariant.findFirstOrThrow({
      where: { garmentId: tee.id, colour: { code: "BLACK" }, size: { code: "M" } },
    });
    const cart = await db.cart.create({
      data: {
        id: `kmail${Date.now()}${Math.random().toString(16).slice(2, 8)}`,
        expiresAt: new Date(Date.now() + 864e5),
      },
    });
    await db.cartItem.create({
      data: { cartId: cart.id, listingId: listing.id, variantId: variant.id, quantity: 1 },
    });
    let sid = "";
    await createCheckout(
      db,
      { createSession: async () => ({ id: (sid = `cs_mail_${eventId}`), url: "x" }) },
      { cartId: cart.id, termsAccepted: true, siteUrl: ctx.siteUrl },
    );
    return handleStripeEvent(
      db,
      {
        id: eventId,
        type: "checkout.session.completed",
        data: {
          object: {
            id: sid,
            payment_status: "paid",
            amount_total: 5899,
            currency: "chf",
            payment_intent: `pi_${eventId}`,
            customer_details: { email: "anna@example.com", name: "Anna Muster" },
            collected_information: {
              shipping_details: {
                name: "Anna Muster",
                address: { line1: "Langstrasse 1", postal_code: "8004", city: "Zürich", country: "CH" },
              },
            },
          },
        },
      },
      hooks
        ? { onOrderCreated: (tx, order) => enqueueOrderEmails(boss, order.id, tx) }
        : {
            onOrderCreated: async () => {
              throw new Error("queue down");
            },
          },
    );
  }

  beforeAll(async () => {
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    boss = await getBoss(url);
    await boss.deleteAllJobs(QUEUES.email);
    await db.emailLog.deleteMany();
    dir = await mkdtemp(path.join(tmpdir(), "mail-"));
    mailer = new FileMailer(dir);
  });

  afterAll(async () => {
    await stopBoss();
    await db?.$disconnect();
    await rm(dir, { recursive: true, force: true });
  });

  it("queues the confirmation and the staff alert in the same transaction as the order", async () => {
    const result = await paidOrder(`evt_mail_${Date.now()}`);
    expect(result.status).toBe("order_created");
    orderId = (result as { orderId: string }).orderId;
    const jobs = await boss.fetch(QUEUES.email, { batchSize: 10 });
    // Both are queued in the same instant, so their order is not defined.
    expect(jobs.map((j) => j.data).filter((d) => (d as { orderId: string }).orderId === orderId)).toEqual(
      expect.arrayContaining([
        { kind: "order-confirmation", orderId },
        { kind: "admin-new-order", orderId },
      ]),
    );
    expect(jobs).toHaveLength(2);
    for (const j of jobs) await boss.complete(QUEUES.email, j.id);
  });

  it("creates neither the order nor its emails when queueing fails", async () => {
    const before = await db.order.count();
    await expect(paidOrder(`evt_fail_${Date.now()}`, false)).rejects.toThrow("queue down");
    expect(await db.order.count()).toBe(before);
    expect(await boss.fetch(QUEUES.email, { batchSize: 10 })).toEqual([]);
  });

  it("sends the confirmation once, with the order details and a private link", async () => {
    expect(await handleEmailJob(db, mailer, { kind: "order-confirmation", orderId }, ctx)).toBe("sent");
    expect(await handleEmailJob(db, mailer, { kind: "order-confirmation", orderId }, ctx)).toBe("skipped"); // retried job
    const files = await readdir(dir);
    expect(files).toHaveLength(1);
    const mail = JSON.parse(await readFile(path.join(dir, files[0]), "utf8"));
    mail.text = mail.text.replace(/\s+/g, " "); // CHF amounts use a non-breaking space
    const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(mail.to).toBe("anna@example.com");
    expect(mail.subject).toBe(`Your ONE·PAC order ${order.number}`);
    expect(mail.idempotencyKey).toBe(`${orderId}:order-confirmation`);
    expect(mail.text).toContain("THANK YOU, ANNA!"); // plain text shows headings in capitals
    expect(mail.text).toContain("Afro Pride");
    expect(mail.text).toContain("CHF 58.99");
    expect(mail.text).toContain("Langstrasse 1");
    expect(mail.html).toContain(`https://onepac.shop/order/${order.number}?key=${order.viewToken}`);
    expect(mail.text).toContain("Heinrichstrasse 75, 8005 Zürich"); // Impressum details in every email
    expect(await db.emailLog.count({ where: { orderId } })).toBe(1);
  });

  it("alerts staff, and skips the alert when no staff address is set", async () => {
    expect(
      await handleEmailJob(db, mailer, { kind: "admin-new-order", orderId }, { siteUrl: ctx.siteUrl }),
    ).toBe("skipped");
    expect(await handleEmailJob(db, mailer, { kind: "admin-new-order", orderId }, ctx)).toBe("sent");
    const log = await db.emailLog.findUniqueOrThrow({
      where: { orderId_kind: { orderId, kind: "admin-new-order" } },
    });
    expect(log.to).toBe("shop@onepac.test");
  });

  it("sends status emails, with the tracking number when shipped", async () => {
    await db.order.update({
      where: { id: orderId },
      data: { status: "SHIPPED", trackingNumber: "99.00.123456.78901234" },
    });
    await enqueueEmail(boss, { kind: "order-status", orderId, status: "SHIPPED" });
    const [job] = await boss.fetch(QUEUES.email);
    expect(job.data).toEqual({ kind: "order-status", orderId, status: "SHIPPED" });
    expect(await handleEmailJob(db, mailer, job.data, ctx)).toBe("sent");
    await boss.complete(QUEUES.email, job.id);
    const files = (await readdir(dir)).filter((f) => f.includes("status_SHIPPED"));
    const mail = JSON.parse(await readFile(path.join(dir, files[0]), "utf8"));
    expect(mail.subject).toMatch(/is on its way$/);
    expect(mail.text).toContain("Tracking number: 99.00.123456.78901234");
  });

  it("rejects malformed jobs", async () => {
    await expect(
      handleEmailJob(db, mailer, { kind: "order-status", orderId, status: "PAID" }, ctx),
    ).rejects.toThrow();
  });
});
