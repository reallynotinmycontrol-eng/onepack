import { z } from "zod";

/**
 * What the studio sends to the server when a design is saved / added to the cart.
 * Validated on the server (CLAUDE.md: zod on every server input). The server
 * re-measures uploads and recomputes DPI; the client values are only a hint.
 */
export const MAX_LAYERS_PER_SIDE = 20;
export const MAX_FABRIC_JSON_BYTES = 256 * 1024;
export const MAX_TEXT_LENGTH = 200;

export const layerKind = z.enum(["image", "text", "design"]);

export const studioLayer = z.object({
  layerId: z.string().regex(/^[a-z0-9-]{1,40}$/i),
  kind: layerKind,
  uploadId: z.string().max(40).optional(),
  designId: z.string().max(40).optional(),
  /** Client-measured DPI (null for vector layers and text). */
  dpi: z.number().int().min(1).max(100_000).nullable(),
  text: z.string().max(MAX_TEXT_LENGTH).optional(),
});

const fabricJson = z
  .record(z.string(), z.unknown())
  .refine((v) => JSON.stringify(v).length <= MAX_FABRIC_JSON_BYTES, "Design is too large");

export const studioSide = z.object({
  fabricJson,
  layers: z.array(studioLayer).max(MAX_LAYERS_PER_SIDE),
});

export const studioDesign = z
  .object({
    garmentCode: z.string().regex(/^[A-Z0-9]{2,20}$/),
    colourCode: z.string().regex(/^[A-Z0-9]{2,20}$/),
    sides: z.object({ FRONT: studioSide.optional(), BACK: studioSide.optional() }),
    lowDpiAccepted: z.boolean(),
  })
  .refine((d) => (d.sides.FRONT?.layers.length ?? 0) + (d.sides.BACK?.layers.length ?? 0) > 0, {
    message: "Add at least one image or text",
  });

export type StudioDesign = z.infer<typeof studioDesign>;
export type StudioLayer = z.infer<typeof studioLayer>;

/** Sides that actually carry a print (a second side adds the surcharge). */
export function usedSides(design: Pick<StudioDesign, "sides">): ("FRONT" | "BACK")[] {
  return (["FRONT", "BACK"] as const).filter((s) => (design.sides[s]?.layers.length ?? 0) > 0);
}
