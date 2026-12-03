import { randomBytes } from "node:crypto";
import { revalidateTag } from "next/cache";
import { apiError, readJson } from "@/lib/api";
import { setGarmentModel } from "@/lib/admin/catalogue";
import {
  GLB_HEADER_BYTES,
  glbJsonEnd,
  inspectGlb,
  MAX_MODEL_BYTES,
  MODEL_CONTENT_TYPE,
  modelComplete,
  modelKey,
  modelStart,
} from "@/lib/admin/model";
import { requireAdmin } from "@/lib/admin/session";
import { CATALOGUE_TAG } from "@/lib/catalogue";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";

type Ctx = RouteContext<"/api/admin/garments/[id]/model">;

async function garmentExists(id: string) {
  return Boolean(await db.garment.findUnique({ where: { id }, select: { id: true } }));
}

/** Step 1: a signed URL the owner's browser PUTs the .glb to (straight to storage). */
export async function POST(request: Request, { params }: Ctx) {
  await requireAdmin(["OWNER"]);
  const { id } = await params;
  if (!(await garmentExists(id))) return apiError(404, "NOT_FOUND", "Garment not found.");
  const input = await readJson(request, modelStart, 1_000);
  if ("error" in input) return input.error;
  const key = modelKey(id, randomBytes(8).toString("hex"));
  const { url, headers } = await getStorage().presignPut(key, MODEL_CONTENT_TYPE, 900);
  return Response.json({ key, url, headers }, { headers: { "Cache-Control": "no-store" } });
}

/** Step 2: check the file is a usable model, then show it in the studio. */
export async function PUT(request: Request, { params }: Ctx) {
  const admin = await requireAdmin(["OWNER"]);
  const { id } = await params;
  const input = await readJson(request, modelComplete, 1_000);
  if ("error" in input) return input.error;
  const { key } = input.data;
  if (!key.startsWith(`models/${id.toLowerCase()}/`)) return apiError(400, "BAD_KEY", "Wrong garment.");
  const storage = getStorage();
  const head = await storage.head(key);
  if (!head) return apiError(400, "NOT_UPLOADED", "The file didn't arrive. Please try again.");
  const reject = async (code: string, message: string) => {
    await storage.delete(key).catch(() => undefined);
    return apiError(400, code, message);
  };
  if (head.size > MAX_MODEL_BYTES) return reject("TOO_LARGE", "3D models can be at most 30 MB.");
  const end = glbJsonEnd(await storage.readStart(key, GLB_HEADER_BYTES));
  if (typeof end !== "number") return reject("BAD_MODEL", end.error);
  const check = inspectGlb(await storage.readStart(key, end));
  if (!check.ok) return reject("BAD_MODEL", check.error);
  await setGarmentModel(db, id, storage.publicUrl(key), admin.id);
  revalidateTag(CATALOGUE_TAG, { expire: 0 });
  return Response.json({ ok: true, parts: check.parts });
}

/** Back to the stand-in shirt. The file stays in storage, so the change can be undone. */
export async function DELETE(_request: Request, { params }: Ctx) {
  const admin = await requireAdmin(["OWNER"]);
  const { id } = await params;
  if (!(await garmentExists(id))) return apiError(404, "NOT_FOUND", "Garment not found.");
  await setGarmentModel(db, id, null, admin.id);
  revalidateTag(CATALOGUE_TAG, { expire: 0 });
  return Response.json({ ok: true });
}
