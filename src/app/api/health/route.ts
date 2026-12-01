import { connection } from "next/server";
import { db } from "@/lib/db";

/** Liveness + DB check for Docker healthchecks and uptime monitoring. */
export async function GET() {
  await connection(); // always run at request time, never prerendered
  try {
    await db.$queryRaw`SELECT 1`;
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
