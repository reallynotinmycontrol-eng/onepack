import { z } from "zod";

/** Print-ready artwork staff upload for a catalogue design (PNG, JPG or SVG; resvg embeds these). */
export const ARTWORK_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/svg+xml": "svg" } as const;
export const MAX_ARTWORK_BYTES = 50 * 1024 * 1024;

export const artworkStart = z.object({
  contentType: z.enum(
    Object.keys(ARTWORK_TYPES) as [keyof typeof ARTWORK_TYPES, ...(keyof typeof ARTWORK_TYPES)[]],
  ),
  size: z.number().int().min(1).max(MAX_ARTWORK_BYTES, "Artwork files can be at most 50 MB."),
});

export const artworkComplete = z.object({
  key: z.string().regex(/^artwork\/[a-z0-9]+\/[0-9a-f]{16}\.(png|jpg|svg)$/),
});

export function artworkKey(designId: string, type: keyof typeof ARTWORK_TYPES, random: string): string {
  return `artwork/${designId.toLowerCase()}/${random}.${ARTWORK_TYPES[type]}`;
}
