/**
 * Launch check against a real database (TEST_DATABASE_URL, migrated + seeded).
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { checkDatabase } from "../checks";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("launch check: database", () => {
  let db: PrismaClient;
  beforeAll(() => {
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  });
  afterAll(async () => {
    await db?.$disconnect();
  });

  it("reports staff, VAT, shipping, catalogue, redirects and jobs", async () => {
    // A leftover seed sample (tagged "sample") must be removed before launch.
    const sample = await db.design.create({
      data: {
        number: 70000 + Math.floor(Math.random() * 9999),
        slug: `sample-${Date.now()}`,
        title: "Sample",
        tags: ["sample"],
      },
    });
    const findings = await checkDatabase(db).finally(() => db.design.delete({ where: { id: sample.id } }));
    const areas = new Set(findings.map((f) => f.area));
    for (const a of ["Staff", "VAT", "Shipping", "Catalogue", "Redirects", "Jobs"])
      expect(areas, a).toContain(a);
    // The seeded test database has Swiss shipping.
    expect(findings).toContainEqual(expect.objectContaining({ area: "Shipping", level: "ok" }));
    expect(findings).toContainEqual(
      expect.objectContaining({
        area: "Catalogue",
        level: "block",
        message: expect.stringMatching(/sample designs/),
      }),
    );
  });
});
