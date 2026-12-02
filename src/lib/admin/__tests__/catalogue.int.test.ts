/**
 * Catalogue admin against a real database (TEST_DATABASE_URL, migrated + seeded).
 */
import { randomBytes } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import {
  checkRedirect,
  deleteRedirect,
  getDesign,
  listDesigns,
  listGarments,
  listRedirects,
  parseChf,
  parseChfDelta,
  readSettings,
  resolveRedirect,
  saveRedirect,
  saveSettings,
  setListingActive,
  updateDesign,
  updateGarment,
} from "../catalogue";

const url = process.env.TEST_DATABASE_URL;

describe("money input", () => {
  it("reads CHF amounts the way staff type them", () => {
    expect(parseChf("49.99")).toBe(4999);
    expect(parseChf("49,9")).toBe(4990);
    expect(parseChf(" 35 ")).toBe(3500);
    expect(parseChf("12.345")).toBeNull();
    expect(parseChf("-1")).toBeNull();
    expect(parseChf("abc")).toBeNull();
    expect(parseChfDelta("+2")).toBe(200);
    expect(parseChfDelta("-1.50")).toBe(-150);
    expect(parseChfDelta("0")).toBe(0);
  });

  it("refuses redirects that would hijack the shop or loop", () => {
    expect(checkRedirect("https://onepac.shop/Product/Old-Tee/", "/p/t-shirt/lion")).toEqual({
      fromPath: "/product/old-tee",
      toPath: "/p/t-shirt/lion",
    });
    expect(() => checkRedirect("/admin/settings", "/")).toThrow(/can't be redirected/);
    expect(() => checkRedirect("/", "/shop")).toThrow(/can't be redirected/);
    expect(() => checkRedirect("/a", "/A/")).toThrow(/itself/);
  });
});

describe.skipIf(!url)("catalogue admin (database)", () => {
  let db: PrismaClient;
  let actorId = "";
  const tag = randomBytes(4).toString("hex");

  beforeAll(async () => {
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    actorId = (
      await db.adminUser.upsert({
        where: { email: "owner.catalogue@onepac.test" },
        update: {},
        create: { email: "owner.catalogue@onepac.test", name: "Owner", role: "OWNER", totpEnabled: true },
      })
    ).id;
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  it("finds, edits and hides designs, with an audit trail", async () => {
    const tee = await db.garment.findUniqueOrThrow({ where: { code: "TSHIRT" } });
    const d = await db.design.create({
      data: {
        number: 80000 + Math.floor(Math.random() * 9999),
        slug: `admin-test-${tag}`,
        title: `Admin Test ${tag}`,
        listings: { create: { garmentId: tee.id } },
      },
    });
    expect((await listDesigns(db, { q: `admin test ${tag}` })).rows.map((r) => r.id)).toEqual([d.id]);
    expect((await listDesigns(db, { q: String(d.number) })).rows.map((r) => r.id)).toContain(d.id);

    await updateDesign(
      db,
      d.id,
      {
        title: `  Admin Test ${tag} Batman `,
        themeId: null,
        tags: ["Hero", "hero", " comic "],
        active: true,
        hiddenForLicensing: true,
        licensingNote: "DC Comics",
      },
      actorId,
    );
    const after = await getDesign(db, d.id);
    expect(after).toMatchObject({
      title: `Admin Test ${tag} Batman`,
      tags: ["hero", "comic"],
      hiddenForLicensing: true,
    });
    expect((await listDesigns(db, { q: tag, filter: "hidden-licensing" })).total).toBe(1);
    expect((await listDesigns(db, { q: tag, filter: "visible" })).total).toBe(0);
    const log = await db.auditLog.findFirstOrThrow({ where: { entityId: d.id, action: "design.updated" } });
    expect(Object.keys(log.data as object).sort()).toEqual([
      "hiddenForLicensing",
      "licensingNote",
      "tags",
      "title",
    ]);

    await setListingActive(db, after!.listings[0].id, false, actorId);
    expect((await db.listing.findUniqueOrThrow({ where: { id: after!.listings[0].id } })).active).toBe(false);
  });

  it("changes a garment's price and per-size adjustments for every colour", async () => {
    const cap = await db.garment.findUniqueOrThrow({ where: { code: "CAP" } });
    const before = (await listGarments(db)).find((g) => g.id === cap.id)!;
    const xl = before.sizeDeltas.find((s) => s.code === "XL")!;
    await updateGarment(
      db,
      cap.id,
      { basePriceRappen: 3600, active: true, descriptionTemplate: null, sizeDeltas: { [xl.sizeId]: 200 } },
      actorId,
    );
    const after = (await listGarments(db)).find((g) => g.id === cap.id)!;
    expect(after.basePriceRappen).toBe(3600);
    expect(after.sizeDeltas.find((s) => s.code === "XL")!.deltaRappen).toBe(200);
    await expect(
      updateGarment(
        db,
        cap.id,
        { basePriceRappen: 50, active: true, descriptionTemplate: null, sizeDeltas: {} },
        actorId,
      ),
    ).rejects.toMatchObject({ code: "BAD_PRICE" });
    // Put it back for other tests.
    await updateGarment(
      db,
      cap.id,
      {
        basePriceRappen: before.basePriceRappen,
        active: true,
        descriptionTemplate: null,
        sizeDeltas: { [xl.sizeId]: 0 },
      },
      actorId,
    );
  });

  it("validates and stores settings, logging only real changes", async () => {
    const before = await readSettings(db);
    await expect(saveSettings(db, { "vat.rateBasisPoints": -5 }, actorId)).rejects.toMatchObject({
      code: "BAD_SETTING",
    });
    expect(await saveSettings(db, { "vat.rateBasisPoints": before["vat.rateBasisPoints"] }, actorId)).toEqual(
      [],
    );
    expect(await saveSettings(db, { "pricing.secondSideSurchargeRappen": 1500 }, actorId)).toEqual([
      "pricing.secondSideSurchargeRappen",
    ]);
    expect((await readSettings(db))["pricing.secondSideSurchargeRappen"]).toBe(1500);
    await saveSettings(
      db,
      { "pricing.secondSideSurchargeRappen": before["pricing.secondSideSurchargeRappen"] },
      actorId,
    );
  });

  it("adds manual redirects, follows chains in one hop and refuses loops", async () => {
    const a = `/old-${tag}-a`;
    const b = `/old-${tag}-b`;
    await saveRedirect(db, { from: b, to: "/shop", statusCode: 301 }, actorId);
    expect(await saveRedirect(db, { from: a, to: b, statusCode: 301 }, actorId)).toEqual({
      fromPath: a,
      toPath: b,
    });
    expect(await resolveRedirect(db, a.toUpperCase() + "/")).toEqual({ toPath: "/shop", statusCode: 301 });
    // Re-pointing b also changes where a ends up.
    await saveRedirect(db, { from: b, to: "/themes", statusCode: 302 }, actorId);
    expect(await resolveRedirect(db, a)).toEqual({ toPath: "/themes", statusCode: 301 });
    await expect(saveRedirect(db, { from: b, to: a, statusCode: 301 }, actorId)).rejects.toMatchObject({
      code: "LOOP",
    });
    expect(await resolveRedirect(db, `/not-redirected-${tag}`)).toBeNull();
    const found = await listRedirects(db, { q: tag, source: "MANUAL" });
    expect(found.total).toBe(2);
    for (const r of found.rows) await deleteRedirect(db, r.id, actorId);
    expect((await listRedirects(db, { q: tag })).total).toBe(0);
  });
});
