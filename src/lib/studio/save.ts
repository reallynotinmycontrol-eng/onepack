import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import { visibleDesign } from "@/lib/catalogue/queries";
import { DPI_MIN } from "@/lib/dpi";
import { sniffType } from "@/lib/uploads/image-info";
import type { Side } from "./geometry";
import { referencedIds, sanitizeSide, StudioInputError, type SanitizedSide } from "./sanitize";
import { studioDesign } from "./schema";

/** What POST /api/customisations accepts. */
export const saveInput = z.object({
  design: studioDesign,
  /** PNG data URLs of each used side, captured in the browser. */
  snapshots: z.object({
    FRONT: z.string().max(3_000_000).optional(),
    BACK: z.string().max(3_000_000).optional(),
  }),
});

export const MAX_SNAPSHOT_BYTES = 2 * 1024 * 1024;

interface Storage {
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  publicUrl(key: string): string;
}

function decodePng(dataUrl: string): Uint8Array {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) throw new StudioInputError("BAD_SNAPSHOT", "Preview must be a PNG");
  const buf = new Uint8Array(Buffer.from(m[1], "base64"));
  if (buf.length > MAX_SNAPSHOT_BYTES || sniffType(buf) !== "image/png") {
    throw new StudioInputError("BAD_SNAPSHOT", "Preview is not a valid PNG");
  }
  return buf;
}

/**
 * Validate and store a studio design as a Customisation. Everything that matters
 * (image sources, DPI, fonts, garment, colour) is decided here, not in the browser.
 * Prices are not stored: the cart computes them from the saved design.
 */
export async function saveCustomisation(
  db: PrismaClient,
  storage: Storage,
  input: z.infer<typeof saveInput>,
): Promise<{ id: string; minDpi: number | null; sides: Side[] }> {
  const { design } = input;

  const garment = await db.garment.findFirst({
    where: { code: design.garmentCode, studioEnabled: true, active: true },
    select: {
      id: true,
      variants: {
        where: { active: true, colour: { code: design.colourCode, active: true } },
        select: { colourId: true },
        take: 1,
      },
    },
  });
  if (!garment) throw new StudioInputError("BAD_GARMENT", "This garment can't be designed");
  const colourId = garment.variants[0]?.colourId;
  if (!colourId) throw new StudioInputError("BAD_COLOUR", "This colour isn't available");

  const sides = (["FRONT", "BACK"] as const).filter((s) => design.sides[s]);
  const refs = sides.map((s) => referencedIds(design.sides[s]!.fabricJson));
  const uploadIds = [...new Set(refs.flatMap((r) => r.uploadIds))];
  const designIds = [...new Set(refs.flatMap((r) => r.designIds))];

  const [uploads, designs] = await Promise.all([
    db.upload.findMany({
      where: { id: { in: uploadIds }, status: "READY" },
      select: { id: true, r2Key: true, mimeType: true, widthPx: true },
    }),
    db.design.findMany({
      where: { id: { in: designIds }, ...visibleDesign, previewUrl: { not: null } },
      select: { id: true, previewUrl: true },
    }),
  ]);
  const lookups = {
    uploads: new Map(
      uploads.map((u) => [
        u.id,
        {
          id: u.id,
          url: storage.publicUrl(u.r2Key),
          widthPx: u.mimeType === "image/svg+xml" ? null : u.widthPx,
        },
      ]),
    ),
    designs: new Map(designs.map((d) => [d.id, { id: d.id, url: d.previewUrl! }])),
  };

  const clean: Partial<Record<Side, SanitizedSide>> = {};
  for (const s of sides) clean[s] = sanitizeSide(design.sides[s]!.fabricJson, lookups);
  const used = sides.filter((s) => clean[s]!.layers.length > 0);
  if (used.length === 0) throw new StudioInputError("EMPTY", "Add at least one image or text");

  const dpis = used.map((s) => clean[s]!.minDpi).filter((d): d is number => d !== null);
  const minDpi = dpis.length ? Math.min(...dpis) : null;
  if (minDpi !== null && minDpi < DPI_MIN && !design.lowDpiAccepted) {
    throw new StudioInputError(
      "LOW_DPI_NOT_ACCEPTED",
      "Please accept the blurry print or use a larger image",
    );
  }

  const id = `c${randomBytes(12).toString("hex")}`;
  const previewUrls: Partial<Record<Side, string>> = {};
  for (const s of used) {
    const dataUrl = input.snapshots[s];
    if (!dataUrl) continue;
    const key = `previews/${id}/${s.toLowerCase()}.png`;
    await storage.put(key, decodePng(dataUrl), "image/png");
    previewUrls[s] = storage.publicUrl(key);
  }

  await db.customisation.create({
    data: {
      id,
      garmentId: garment.id,
      colourId,
      lowDpiAccepted: minDpi !== null && minDpi < DPI_MIN,
      minDpi,
      uploads: {
        connect: [...new Set(used.flatMap((s) => clean[s]!.uploadIds))].map((uid) => ({ id: uid })),
      },
      sides: {
        create: used.map((s) => ({
          side: s,
          fabricJson: clean[s]!.fabricJson as object,
          layers: clean[s]!.layers as object[],
          previewUrl: previewUrls[s] ?? null,
          printFileStatus: "NOT_REQUIRED" as const,
        })),
      },
    },
  });
  return { id, minDpi, sides: used };
}
