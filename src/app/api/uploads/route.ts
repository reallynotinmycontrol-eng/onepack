import { randomBytes } from "node:crypto";
import { apiError, readJson } from "@/lib/api";
import { db } from "@/lib/db";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getStorage } from "@/lib/storage";
import { cleanFilename, createUploadInput, uploadKey } from "@/lib/uploads/policy";

/**
 * Step 1 of a studio upload: register it and hand out a signed URL. The browser
 * then PUTs the file straight to storage (R2), so the app server never streams it.
 */
export async function POST(request: Request) {
  if (!rateLimit(`upload:${clientIp(request.headers)}`, 30, 10 * 60_000)) {
    return apiError(429, "RATE_LIMITED", "Too many uploads. Please wait a few minutes.");
  }
  const input = await readJson(request, createUploadInput, 2_000);
  if ("error" in input) return input.error;
  const { filename, contentType, size } = input.data;

  const id = `u${randomBytes(12).toString("hex")}`;
  const key = uploadKey(id, contentType);
  await db.upload.create({
    data: {
      id,
      r2Key: key,
      originalName: cleanFilename(filename),
      mimeType: contentType,
      sizeBytes: size,
      status: "PENDING",
    },
  });
  const { url, headers } = await getStorage().presignPut(key, contentType);
  return Response.json(
    { uploadId: id, url, headers },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
