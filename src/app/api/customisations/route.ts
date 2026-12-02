import { apiError, readJson } from "@/lib/api";
import { db } from "@/lib/db";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { StudioInputError } from "@/lib/studio/sanitize";
import { saveCustomisation, saveInput } from "@/lib/studio/save";
import { getStorage } from "@/lib/storage";

/** Save a studio design. Returns its id; the cart (module 6) adds it by id. */
export async function POST(request: Request) {
  if (!rateLimit(`customisation:${clientIp(request.headers)}`, 30, 10 * 60_000)) {
    return apiError(429, "RATE_LIMITED", "Too many saves. Please wait a few minutes.");
  }
  const input = await readJson(request, saveInput, 7_000_000);
  if ("error" in input) return input.error;
  try {
    const saved = await saveCustomisation(db, getStorage(), input.data);
    return Response.json(saved, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof StudioInputError) return apiError(400, err.code, err.message);
    throw err;
  }
}
