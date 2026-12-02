/**
 * Staff accounts: invite-only, password + mandatory TOTP (2FA). Plain functions
 * taking a Prisma client so they are tested against a real database.
 */
import { createHash, randomBytes } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { hashPassword, MIN_PASSWORD_LENGTH, verifyPassword } from "@/lib/auth/password";
import { open, seal } from "@/lib/auth/secret-box";
import { verifyTotp } from "@/lib/auth/totp";

type Db = PrismaClient;
export type AdminRole = "OWNER" | "PRODUCTION";

export const INVITE_HOURS = 48;

export class AccountError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function audit(
  db: Pick<Db, "auditLog">,
  actorId: string | null,
  action: string,
  entityType: string,
  entityId: string,
  data?: Record<string, unknown>,
): Promise<void> {
  await db.auditLog.create({
    data: { actorId, action, entityType, entityId, data: data as object | undefined },
  });
}

/**
 * Invite (or re-invite) a staff member. Re-inviting resets their password and 2FA.
 * Returns the one-time token; only its hash is stored.
 */
export async function createInvite(
  db: Db,
  input: { email: string; name: string; role: AdminRole },
  actorId: string | null = null,
  now = new Date(),
): Promise<{ userId: string; token: string; expiresAt: Date }> {
  const email = input.email.trim().toLowerCase();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + INVITE_HOURS * 3600_000);
  const data = {
    name: input.name.trim(),
    role: input.role,
    active: true,
    passwordHash: null,
    totpSecretEnc: null,
    totpEnabled: false,
    totpLastStep: null,
    inviteTokenHash: sha256(token),
    inviteExpiresAt: expiresAt,
  };
  const user = await db.adminUser.upsert({ where: { email }, create: { email, ...data }, update: data });
  await audit(db, actorId, "admin.invited", "AdminUser", user.id, { email, role: input.role });
  return { userId: user.id, token, expiresAt };
}

export async function findInvite(db: Db, token: string, now = new Date()) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const user = await db.adminUser.findUnique({
    where: { inviteTokenHash: sha256(token) },
    select: { id: true, email: true, name: true, role: true, active: true, inviteExpiresAt: true },
  });
  if (!user || !user.active || !user.inviteExpiresAt || user.inviteExpiresAt < now) return null;
  return user;
}

/** Set the password and enrol 2FA in one go; the first code proves the authenticator works. */
export async function acceptInvite(
  db: Db,
  input: { token: string; password: string; totpSecret: string; code: string },
  now = new Date(),
): Promise<{ userId: string }> {
  const user = await findInvite(db, input.token, now);
  if (!user) throw new AccountError("INVITE_INVALID", "This invite link is invalid or has expired.");
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    throw new AccountError("WEAK_PASSWORD", `Use at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if (input.password.toLowerCase().includes(user.email.split("@")[0])) {
    throw new AccountError("WEAK_PASSWORD", "Don't use your email address in the password.");
  }
  const step = verifyTotp(input.totpSecret, input.code, { now: now.getTime() });
  if (step === null)
    throw new AccountError("BAD_CODE", "That code didn't match. Check the time on your phone and try again.");

  await db.adminUser.update({
    where: { id: user.id },
    data: {
      passwordHash: await hashPassword(input.password),
      totpSecretEnc: seal(input.totpSecret),
      totpEnabled: true,
      totpLastStep: step,
      inviteTokenHash: null,
      inviteExpiresAt: null,
    },
  });
  await audit(db, user.id, "admin.enrolled", "AdminUser", user.id);
  return { userId: user.id };
}

export interface SignedInAdmin {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
}

/** Password + a fresh TOTP code. Every failure looks the same to the caller. */
export async function authenticate(
  db: Db,
  input: { email: string; password: string; code: string },
  now = new Date(),
): Promise<SignedInAdmin | null> {
  const email = input.email.trim().toLowerCase();
  const user = await db.adminUser.findUnique({ where: { email } });
  const passwordOk = await verifyPassword(input.password, user?.passwordHash); // always spends the time
  if (!user || !user.active || !user.totpEnabled || !user.totpSecretEnc || !passwordOk) {
    await audit(db, null, "admin.login_failed", "AdminUser", user?.id ?? email, { reason: "credentials" });
    return null;
  }
  const step = verifyTotp(open(user.totpSecretEnc), input.code, {
    now: now.getTime(),
    lastStep: user.totpLastStep,
  });
  if (step === null) {
    await audit(db, null, "admin.login_failed", "AdminUser", user.id, { reason: "code" });
    return null;
  }
  // Record the step so the same code can't be replayed (guarded against a concurrent login with it).
  const claimed = await db.adminUser.updateMany({
    where: { id: user.id, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] },
    data: { totpLastStep: step, lastLoginAt: now },
  });
  if (claimed.count === 0) return null;
  await audit(db, user.id, "admin.login", "AdminUser", user.id);
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}
