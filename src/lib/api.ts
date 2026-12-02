import "server-only";
import { z } from "zod";

/** Consistent JSON errors for API routes. Never include internals or secrets. */
export function apiError(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function readJson<T>(request: Request, schema: z.ZodType<T>, maxBytes: number) {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > maxBytes) return { error: apiError(413, "TOO_LARGE", "Request too large") } as const;
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > maxBytes) return { error: apiError(413, "TOO_LARGE", "Request too large") } as const;
    body = JSON.parse(text);
  } catch {
    return { error: apiError(400, "BAD_JSON", "Invalid JSON") } as const;
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success)
    return { error: apiError(400, "INVALID", parsed.error.issues[0]?.message ?? "Invalid input") } as const;
  return { data: parsed.data } as const;
}
