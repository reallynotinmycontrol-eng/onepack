import { apiError } from "@/lib/api";
import { db } from "@/lib/db";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getStorage } from "@/lib/storage";
import { HEADER_BYTES, readImageInfo, svgIsSafe } from "@/lib/uploads/image-info";
import { MAX_PIXELS, MAX_UPLOAD_BYTES } from "@/lib/uploads/policy";

/**
 * Step 2: the browser says the file is in storage. We check it ourselves: it must
 * exist, be at most 15 MB, really be the declared image type (from its bytes, not
 * its name), and we read its pixel size for the DPI check.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/uploads/[id]/complete">) {
  if (!rateLimit(`upload-complete:${clientIp(request.headers)}`, 60, 10 * 60_000)) {
    return apiError(429, "RATE_LIMITED", "Too many requests");
  }
  const { id } = await ctx.params;
  if (!/^u[0-9a-f]{24}$/.test(id)) return apiError(404, "NOT_FOUND", "Upload not found");
  const upload = await db.upload.findUnique({ where: { id } });
  if (!upload) return apiError(404, "NOT_FOUND", "Upload not found");

  const storage = getStorage();
  const publicUrl = storage.publicUrl(upload.r2Key);
  if (upload.status === "READY") {
    return Response.json({
      uploadId: id,
      url: publicUrl,
      widthPx: upload.widthPx,
      heightPx: upload.heightPx,
      type: upload.mimeType,
    });
  }
  if (upload.status === "REJECTED")
    return apiError(422, "REJECTED", upload.reviewNote ?? "This file was rejected");

  const reject = async (code: string, message: string) => {
    await db.upload.update({ where: { id }, data: { status: "REJECTED", reviewNote: message } });
    return apiError(422, code, message);
  };

  const head = await storage.head(upload.r2Key);
  if (!head) return apiError(409, "NOT_UPLOADED", "The file hasn't arrived yet");
  if (head.size > MAX_UPLOAD_BYTES) return reject("TOO_LARGE", "The file is larger than 15 MB");

  const isSvg = upload.mimeType === "image/svg+xml";
  const bytes = await storage.readStart(upload.r2Key, isSvg ? head.size : HEADER_BYTES);
  const info = readImageInfo(bytes);
  if (!info || info.type !== upload.mimeType)
    return reject("WRONG_TYPE", "The file isn't the image type it claims to be");
  if (isSvg && !svgIsSafe(new TextDecoder().decode(bytes))) {
    return reject("UNSAFE_SVG", "SVGs with scripts or external links aren't allowed");
  }
  if (!isSvg && (!info.width || !info.height)) return reject("UNREADABLE", "We couldn't read the image size");
  if (info.width && info.height && info.width * info.height > MAX_PIXELS) {
    return reject("TOO_MANY_PIXELS", "The image is too large in pixels");
  }

  await db.upload.update({
    where: { id },
    data: { status: "READY", sizeBytes: head.size, widthPx: info.width, heightPx: info.height },
  });
  return Response.json({
    uploadId: id,
    url: publicUrl,
    widthPx: info.width,
    heightPx: info.height,
    type: info.type,
  });
}
