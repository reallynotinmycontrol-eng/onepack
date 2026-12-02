import { z } from "zod";
import type { ImageType } from "./image-info";

/** Studio upload rules (CLAUDE.md section 6). */
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
export const UPLOAD_TYPES: Record<ImageType, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/svg+xml": "svg",
};
/** Largest raster we accept (guards against decompression bombs in the print job). */
export const MAX_PIXELS = 12_000 * 12_000;

export const createUploadInput = z.object({
  filename: z.string().trim().min(1).max(200),
  contentType: z.enum(Object.keys(UPLOAD_TYPES) as [ImageType, ...ImageType[]]),
  size: z.number().int().min(1).max(MAX_UPLOAD_BYTES),
});

export function uploadKey(id: string, type: ImageType, now = new Date()): string {
  const month = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  return `uploads/${month}/${id}.${UPLOAD_TYPES[type]}`;
}

/** Keep a readable, harmless original name for admin (no paths, no control characters). */
export function cleanFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "upload";
  return base.replace(/[^\p{L}\p{N} ._()-]/gu, "_").slice(0, 120) || "upload";
}
