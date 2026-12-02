/**
 * Invite a staff member (or re-invite to reset their password and 2FA):
 *   pnpm admin:invite owner@onepac.shop "Owner Name" OWNER
 * Prints a one-time setup link (valid 48 h). Send it to the person directly.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { createInvite, INVITE_HOURS } from "../src/lib/admin/accounts";

const [email, name, role = "PRODUCTION"] = process.argv.slice(2);
if (!email || !name || !["OWNER", "PRODUCTION"].includes(role)) {
  console.error('Usage: pnpm admin:invite <email> "<name>" <OWNER|PRODUCTION>');
  process.exit(2);
}
async function main() {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    const { token } = await createInvite(db, { email, name, role: role as "OWNER" | "PRODUCTION" });
    const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
    console.log(`Invite for ${email} (${role}), valid ${INVITE_HOURS} hours:`);
    console.log(`${site}/admin/setup?token=${token}`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
