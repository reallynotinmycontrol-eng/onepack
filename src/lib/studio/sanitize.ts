/**
 * Rebuild a studio side from client JSON, keeping only what we understand.
 *
 * The browser's Fabric JSON is untrusted: it could carry any URL (the print job
 * would fetch it), scripts in SVG, huge numbers, filters or clip paths. We keep
 * a fixed set of properties per object type, take image sources from our own
 * records (upload id / design id) and recompute DPI from the server-measured
 * pixel width. Pure function: the lookups are passed in.
 */
import { MAX_LAYERS_PER_SIDE, MAX_TEXT_LENGTH } from "./schema";
import { layerDpi } from "./geometry";
import { fontFamilyFor } from "./fonts";

export class StudioInputError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface TrustedUpload {
  id: string;
  url: string;
  /** null for SVG (vector). */
  widthPx: number | null;
}

export interface TrustedDesign {
  id: string;
  url: string;
}

export interface SanitizedLayer {
  layerId: string;
  kind: "image" | "text" | "design";
  uploadId?: string;
  designId?: string;
  dpi: number | null;
  text?: string;
}

export interface SanitizedSide {
  fabricJson: { version: string; objects: Record<string, unknown>[] };
  layers: SanitizedLayer[];
  uploadIds: string[];
  /** Lowest DPI of the side's raster images, null if none. */
  minDpi: number | null;
}

const HEX = /^#[0-9a-f]{6}$/i;
const ID = /^[a-z0-9-]{1,40}$/i;
const num = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback;

/** Geometry shared by every object; positions are logical px of a ≤ 60 × 60 cm area. */
function geometry(o: Record<string, unknown>) {
  return {
    left: num(o.left, -1200, 2400, 0),
    top: num(o.top, -1200, 2400, 0),
    width: num(o.width, 1, 20_000, 1),
    height: num(o.height, 1, 20_000, 1),
    scaleX: num(o.scaleX, 0.001, 100, 1),
    scaleY: num(o.scaleY, 0.001, 100, 1),
    angle: num(o.angle, -360, 360, 0),
    flipX: o.flipX === true,
    flipY: o.flipY === true,
    opacity: num(o.opacity, 0, 1, 1),
    originX: oneOf(o.originX, ["left", "center", "right"] as const, "left"),
    originY: oneOf(o.originY, ["top", "center", "bottom"] as const, "top"),
  };
}

export function sanitizeSide(
  raw: Record<string, unknown>,
  lookups: { uploads: Map<string, TrustedUpload>; designs: Map<string, TrustedDesign> },
): SanitizedSide {
  const objects = Array.isArray(raw.objects) ? raw.objects : [];
  if (objects.length > MAX_LAYERS_PER_SIDE) {
    throw new StudioInputError("TOO_MANY_LAYERS", `At most ${MAX_LAYERS_PER_SIDE} layers per side`);
  }
  const out: Record<string, unknown>[] = [];
  const layers: SanitizedLayer[] = [];
  const uploadIds = new Set<string>();
  const seen = new Set<string>();
  let minDpi: number | null = null;

  for (const item of objects) {
    if (!item || typeof item !== "object") throw new StudioInputError("BAD_LAYER", "Invalid layer");
    const o = item as Record<string, unknown>;
    const layerId = typeof o.layerId === "string" && ID.test(o.layerId) ? o.layerId : null;
    if (!layerId || seen.has(layerId))
      throw new StudioInputError("BAD_LAYER", "Invalid or duplicate layer id");
    seen.add(layerId);
    const label = typeof o.label === "string" ? o.label.slice(0, 60) : "";

    if (o.type === "IText" && o.kind === "text") {
      const text = typeof o.text === "string" ? o.text.slice(0, MAX_TEXT_LENGTH) : "";
      if (!text.trim()) continue; // empty text layers are dropped
      const fontId = typeof o.fontId === "string" && fontFamilyFor(o.fontId) ? o.fontId : "archivo-black";
      const fill = typeof o.fill === "string" && HEX.test(o.fill) ? o.fill.toLowerCase() : "#111111";
      out.push({
        type: "IText",
        ...geometry(o),
        text,
        fontId,
        fontFamily: fontFamilyFor(fontId),
        fontSize: num(o.fontSize, 6, 600, 72),
        fill,
        textAlign: oneOf(o.textAlign, ["left", "center", "right"] as const, "center"),
        lineHeight: num(o.lineHeight, 0.5, 3, 1.16),
        charSpacing: num(o.charSpacing, -500, 2000, 0),
        layerId,
        kind: "text",
        label: label || "Text",
        autoColour: o.autoColour === true,
        naturalWidthPx: null,
      });
      layers.push({ layerId, kind: "text", dpi: null, text });
      continue;
    }

    if (o.type === "Image" && o.kind === "image") {
      const upload = typeof o.uploadId === "string" ? lookups.uploads.get(o.uploadId) : undefined;
      if (!upload)
        throw new StudioInputError("UPLOAD_NOT_READY", "An image is still uploading or was rejected");
      const g = geometry(o);
      const dpi = layerDpi(upload.widthPx, g.width * g.scaleX);
      if (dpi !== null) minDpi = minDpi === null ? dpi : Math.min(minDpi, dpi);
      uploadIds.add(upload.id);
      out.push({
        type: "Image",
        ...g,
        src: upload.url,
        crossOrigin: "anonymous",
        layerId,
        kind: "image",
        label: label || "Image",
        uploadId: upload.id,
        naturalWidthPx: upload.widthPx,
      });
      layers.push({ layerId, kind: "image", uploadId: upload.id, dpi });
      continue;
    }

    if (o.type === "Image" && o.kind === "design") {
      const design = typeof o.designId === "string" ? lookups.designs.get(o.designId) : undefined;
      if (!design) throw new StudioInputError("UNKNOWN_DESIGN", "A design is no longer available");
      // Ready-made designs print from their own artwork file, so they have no DPI limit here.
      out.push({
        type: "Image",
        ...geometry(o),
        src: design.url,
        crossOrigin: "anonymous",
        layerId,
        kind: "design",
        label: label || "Design",
        designId: design.id,
        naturalWidthPx: null,
      });
      layers.push({ layerId, kind: "design", designId: design.id, dpi: null });
      continue;
    }

    throw new StudioInputError("BAD_LAYER", "Unsupported layer type");
  }

  return {
    fabricJson: { version: typeof raw.version === "string" ? raw.version.slice(0, 20) : "7", objects: out },
    layers,
    uploadIds: [...uploadIds],
    minDpi,
  };
}

/** The image ids referenced by a side, for loading trusted records before sanitising. */
export function referencedIds(raw: Record<string, unknown>): { uploadIds: string[]; designIds: string[] } {
  const objects = Array.isArray(raw.objects) ? (raw.objects as Record<string, unknown>[]) : [];
  const pick = (key: string) =>
    objects
      .map((o) => o?.[key])
      .filter((v): v is string => typeof v === "string" && ID.test(v))
      .slice(0, MAX_LAYERS_PER_SIDE);
  return { uploadIds: pick("uploadId"), designIds: pick("designId") };
}
