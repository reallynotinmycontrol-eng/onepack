import { apiError } from "@/lib/api";
import { getLocalStorage } from "@/lib/storage";
import { MAX_UPLOAD_BYTES } from "@/lib/uploads/policy";

const STAFF_UPLOAD_BYTES = 50 * 1024 * 1024;

/**
 * Stand-in for R2 in development and tests (only when R2 isn't configured).
 * PUT needs a signature from presignPut; GET serves stored files.
 */
const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
  glb: "model/gltf-binary",
};

async function keyOf(ctx: RouteContext<"/api/storage/local/[...key]">) {
  return (await ctx.params).key.join("/");
}

export async function PUT(request: Request, ctx: RouteContext<"/api/storage/local/[...key]">) {
  const storage = getLocalStorage();
  if (!storage) return apiError(404, "NOT_FOUND", "Not found");
  const key = await keyOf(ctx);
  const url = new URL(request.url);
  if (
    !storage.verify(key, Number(url.searchParams.get("expires")), url.searchParams.get("signature") ?? "")
  ) {
    return apiError(403, "BAD_SIGNATURE", "Upload link expired or invalid");
  }
  const body = new Uint8Array(await request.arrayBuffer());
  // Staff files (artwork, 3D models) are bigger than customer uploads; their routes check sizes.
  const limit = /^(artwork|models)\//.test(key) ? STAFF_UPLOAD_BYTES : MAX_UPLOAD_BYTES;
  if (body.length > limit) return apiError(413, "TOO_LARGE", "File too large");
  await storage.put(key, body);
  return new Response(null, { status: 200 });
}

export async function GET(_request: Request, ctx: RouteContext<"/api/storage/local/[...key]">) {
  const storage = getLocalStorage();
  if (!storage) return apiError(404, "NOT_FOUND", "Not found");
  const key = await keyOf(ctx);
  try {
    const body = await storage.read(key);
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": TYPES[key.split(".").pop() ?? ""] ?? "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        // Even if an SVG slipped through, it can't run anything when opened directly.
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return apiError(404, "NOT_FOUND", "Not found");
  }
}
