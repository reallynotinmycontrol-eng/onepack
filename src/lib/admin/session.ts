import "server-only";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import type { AdminRole } from "./accounts";

export interface CurrentAdmin {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
}

/**
 * Guard for every admin page AND every admin server action. The account is re-read
 * from the database each time, so deactivating someone takes effect immediately.
 * Pass roles to restrict (e.g. settings are OWNER only).
 */
export async function requireAdmin(roles: AdminRole[] = ["OWNER", "PRODUCTION"]): Promise<CurrentAdmin> {
  await connection(); // always per request; Auth.js uses crypto before reading cookies
  const session = await auth();
  if (!session?.user?.id) redirect("/admin/login");
  const admin = await db.adminUser.findFirst({
    where: { id: session.user.id, active: true, totpEnabled: true },
    select: { id: true, email: true, name: true, role: true },
  });
  if (!admin) redirect("/admin/login");
  if (!roles.includes(admin.role)) notFound();
  return admin;
}
