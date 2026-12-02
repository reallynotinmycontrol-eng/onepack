import { randomBytes } from "node:crypto";
import { apiError, readJson } from "@/lib/api";
import { artworkComplete, artworkKey, artworkStart, MAX_ARTWORK_BYTES } from "@/lib/admin/artwork";
import { setDesignArtwork } from "@/lib/admin/catalogue";
import { requireAdmin } from "@/lib/admin/session";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { HEADER_BYTES, readImageInfo, sniffType, svgIsSafe } from "@/lib/uploads/image-info";

type Ctx = RouteContext<"/api/admin/designs/[id]/artwork">;

/** Step 1: a signed URL the admin's browser PUTs the artwork to (straight to storage). */
export async function POST(request: Request, { params }: Ctx) {
  await requireAdmin();
  const { id } = await params;
  if (!(await db.design.findUnique({ where: { id }, select: { id: true } }))) {
    return apiError(404, "NOT_FOUND", "Design not found.");
  }
  const input = await readJson(request, artworkStart, 1_000);
  if ("error" in input) return input.error;
  const key = artworkKey(id, input.data.contentType, randomBytes(8).toString("hex"));
  const { url, headers } = await getStorage().presignPut(key, input.data.contentType, 900);
  return Response.json({ key, url, headers }, { headers: { "Cache-Control": "no-store" } });
}

/** Step 2: check the uploaded file really is an image of the declared kind, then use it. */
export async function PUT(request: Request, { params }: Ctx) {
  const admin = await requireAdmin();
  const { id } = await params;
  const input = await readJson(request, artworkComplete, 1_000);
  if ("error" in input) return input.error;
  const { key } = input.data;
  if (!key.startsWith(`artwork/${id.toLowerCase()}/`)) return apiError(400, "BAD_KEY", "Wrong design.");
  const storage = getStorage();
  const head = await storage.head(key);
  if (!head) return apiError(400, "NOT_UPLOADED", "The file didn't arrive. Please try again.");
  // A rejected file is deleted again, so nothing unchecked stays in storage.
  const reject = async (code: string, message: string) => {
    await storage.delete(key).catch(() => undefined);
    return apiError(400, code, message);
  };
  if (head.size > MAX_ARTWORK_BYTES) return reject("TOO_LARGE", "Artwork files can be at most 50 MB.");
  const start = await storage.readStart(key, HEADER_BYTES);
  const type = sniffType(start);
  const ext = key.split(".").pop();
  const expected = { png: "image/png", jpg: "image/jpeg", svg: "image/svg+xml" }[ext ?? ""];
  if (!type || type !== expected) return reject("BAD_TYPE", "That file isn't a PNG, JPG or SVG.");
  if (type === "image/svg+xml" && !svgIsSafe(Buffer.from(await storage.get(key)).toString("utf8"))) {
    return reject("UNSAFE_SVG", "That SVG contains scripts or external links.");
  }
  const info = readImageInfo(start);
  await setDesignArtwork(db, id, storage.publicUrl(key), admin.id);
  return Response.json({ ok: true, width: info?.width ?? null, height: info?.height ?? null });
}
