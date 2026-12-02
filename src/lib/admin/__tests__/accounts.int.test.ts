/**
 * Staff accounts against a real database (TEST_DATABASE_URL, migrated + seeded).
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { base32Decode, hotp, newTotpSecret, totpStep } from "@/lib/auth/totp";
import { acceptInvite, authenticate, createInvite, findInvite } from "../accounts";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("staff accounts (database)", () => {
  let db: PrismaClient;
  const email = "anna.production@onepac.test";
  const password = "a long enough passphrase";
  const secret = newTotpSecret();
  const codeAt = (ms: number) => hotp(base32Decode(secret), totpStep(ms));
  const t0 = Date.parse("2026-12-02T10:00:00Z");

  beforeAll(async () => {
    process.env.AUTH_SECRET ??= "test-only-auth-secret-at-least-32-characters";
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    await db.auditLog.deleteMany();
    await db.adminUser.deleteMany({ where: { email } });
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  let token = "";

  it("invites a staff member with a one-time link that expires", async () => {
    ({ token } = await createInvite(
      db,
      { email: " Anna.Production@onepac.test ", name: "Anna", role: "PRODUCTION" },
      null,
      new Date(t0),
    ));
    expect(await findInvite(db, token, new Date(t0 + 47 * 3600_000))).toMatchObject({
      email,
      role: "PRODUCTION",
    });
    expect(await findInvite(db, token, new Date(t0 + 49 * 3600_000))).toBeNull();
    const stored = await db.adminUser.findUniqueOrThrow({ where: { email } });
    expect(stored.inviteTokenHash).not.toBe(token); // only the hash is stored
  });

  it("refuses weak passwords and a wrong first code", async () => {
    const now = new Date(t0 + 60_000);
    await expect(
      acceptInvite(db, { token, password: "short", totpSecret: secret, code: codeAt(now.getTime()) }, now),
    ).rejects.toMatchObject({ code: "WEAK_PASSWORD" });
    await expect(
      acceptInvite(
        db,
        { token, password: "anna.production rules ok", totpSecret: secret, code: codeAt(now.getTime()) },
        now,
      ),
    ).rejects.toMatchObject({ code: "WEAK_PASSWORD" });
    await expect(
      acceptInvite(db, { token, password, totpSecret: secret, code: "000000" }, now),
    ).rejects.toMatchObject({ code: "BAD_CODE" });
  });

  it("enrols password + 2FA and burns the invite", async () => {
    const now = new Date(t0 + 120_000);
    await acceptInvite(db, { token, password, totpSecret: secret, code: codeAt(now.getTime()) }, now);
    const user = await db.adminUser.findUniqueOrThrow({ where: { email } });
    expect(user).toMatchObject({ totpEnabled: true, inviteTokenHash: null });
    expect(user.totpSecretEnc).not.toContain(secret); // encrypted at rest
    expect(user.passwordHash?.startsWith("scrypt$")).toBe(true);
    expect(await findInvite(db, token, now)).toBeNull();
  });

  it("signs in with password + a fresh code, never a reused one", async () => {
    const now = t0 + 10 * 60_000;
    const code = codeAt(now);
    expect(
      await authenticate(db, { email: "ANNA.production@onepac.test", password, code }, new Date(now)),
    ).toMatchObject({ email, role: "PRODUCTION" });
    expect(await authenticate(db, { email, password, code }, new Date(now))).toBeNull(); // replay
    expect(
      await authenticate(db, { email, password, code: codeAt(now + 30_000) }, new Date(now + 30_000)),
    ).not.toBeNull();
  });

  it("refuses wrong passwords, wrong codes and deactivated staff, and logs it", async () => {
    const now = t0 + 20 * 60_000;
    expect(
      await authenticate(db, { email, password: "wrong password!!", code: codeAt(now) }, new Date(now)),
    ).toBeNull();
    expect(await authenticate(db, { email, password, code: "123456" }, new Date(now))).toBeNull();
    expect(
      await authenticate(db, { email: "nobody@onepac.test", password, code: codeAt(now) }, new Date(now)),
    ).toBeNull();
    await db.adminUser.update({ where: { email }, data: { active: false } });
    expect(
      await authenticate(db, { email, password, code: codeAt(now + 60_000) }, new Date(now + 60_000)),
    ).toBeNull();
    await db.adminUser.update({ where: { email }, data: { active: true } });

    const actions = (await db.auditLog.findMany({ orderBy: { createdAt: "asc" } })).map((a) => a.action);
    expect(actions.filter((a) => a === "admin.login_failed").length).toBeGreaterThanOrEqual(4);
    expect(actions).toContain("admin.login");
    expect(actions).toContain("admin.enrolled");
  });

  it("re-inviting resets the password and 2FA", async () => {
    await createInvite(db, { email, name: "Anna", role: "PRODUCTION" });
    const user = await db.adminUser.findUniqueOrThrow({ where: { email } });
    expect(user).toMatchObject({ passwordHash: null, totpEnabled: false, totpSecretEnc: null });
    const now = t0 + 30 * 60_000;
    expect(await authenticate(db, { email, password, code: codeAt(now) }, new Date(now))).toBeNull();
  });
});
