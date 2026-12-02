import { requireAdmin } from "@/lib/admin/session";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";

/** Staff download of a rendered print file (3543 × 4724 px PNG). */
export async function GET(request: Request, { params }: RouteContext<"/api/admin/print-files/[sideId]">) {
  await requireAdmin();
  const { sideId } = await params;
  const side = await db.customisationSide.findUnique({
    where: { id: sideId },
    select: { printFileStatus: true, printFileUrl: true, side: true },
  });
  if (!side || side.printFileStatus !== "DONE" || !side.printFileUrl) {
    return new Response("Not found", { status: 404 });
  }
  const raw = new URL(request.url).searchParams.get("name") ?? `print-${side.side.toLowerCase()}`;
  const name = raw.replace(/[^A-Za-z0-9-]/g, "").slice(0, 60) || "print";
  const body = await getStorage().get(side.printFileUrl);
  return new Response(Buffer.from(body), {
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition": `attachment; filename="${name}.png"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
