/**
 * Studio geometry. The editor works in "logical pixels": PX_PER_MM per millimetre
 * of the real print area, so a 30 × 40 cm area is a 600 × 800 canvas. The canvas is
 * scaled with CSS for display; print files are rendered at 300 DPI from the SVG
 * export (module 7), so this resolution only affects editing.
 */
import { effectiveDpi, rateDpi, type DpiRating } from "@/lib/dpi";

export const PX_PER_MM = 2;
export const PX_PER_CM = PX_PER_MM * 10;

export type Side = "FRONT" | "BACK";
export const SIDES: Side[] = ["FRONT", "BACK"];

export interface PrintArea {
  widthMm: number;
  heightMm: number;
}

export function canvasSize(area: PrintArea) {
  return { width: area.widthMm * PX_PER_MM, height: area.heightMm * PX_PER_MM };
}

export function pxToCm(px: number): number {
  return px / PX_PER_CM;
}

export function cmToPx(cm: number): number {
  return cm * PX_PER_CM;
}

/** Share of the print area's width that new or edited text may fill. */
export const TEXT_MAX_WIDTH_SHARE = 0.9;

/** The scale that keeps a layer at most `maxPx` wide. Only ever shrinks. */
export function shrinkToFit(scaledWidthPx: number, scale: number, maxPx: number): number {
  return scaledWidthPx > maxPx && scaledWidthPx > 0 ? scale * (maxPx / scaledWidthPx) : scale;
}

/** Round to 0.1 cm for display. */
export function formatCm(px: number): string {
  return `${(Math.round(pxToCm(px) * 10) / 10).toFixed(1)} cm`;
}

export type PresetId = "centre" | "left-chest" | "full-back";

export interface Placement {
  /** Horizontal centre of the layer, logical px. */
  centerX: number;
  /** Top edge of the layer, logical px. */
  top: number;
  /** Target width, logical px. */
  width: number;
}

/** Presets offered per side (CLAUDE.md section 6: centre, left chest, full back). */
export const PRESETS_BY_SIDE: Record<Side, PresetId[]> = {
  FRONT: ["centre", "left-chest"],
  BACK: ["centre", "full-back"],
};

/**
 * Where a preset puts a layer. "Left chest" is the wearer's left, which is the
 * viewer's right when looking at the front of the shirt.
 */
export function presetPlacement(preset: PresetId, area: PrintArea): Placement {
  const { width: w, height: h } = canvasSize(area);
  switch (preset) {
    case "left-chest": {
      const width = Math.min(cmToPx(9), w * 0.35);
      return { centerX: w * 0.72, top: Math.min(cmToPx(3), h * 0.08), width };
    }
    case "full-back":
      return { centerX: w / 2, top: h * 0.05, width: w * 0.92 };
    case "centre":
    default:
      return { centerX: w / 2, top: h * 0.1, width: w * 0.8 };
  }
}

/**
 * Print resolution of an image layer: its pixel width over its printed width.
 * Vector images (SVG) have no DPI limit and return null.
 */
export function layerDpi(naturalWidthPx: number | null, displayedWidthPx: number): number | null {
  if (naturalWidthPx === null || displayedWidthPx <= 0) return null;
  return effectiveDpi(naturalWidthPx, pxToCm(displayedWidthPx));
}

export function layerDpiRating(dpi: number | null): DpiRating {
  return dpi === null ? "good" : rateDpi(dpi);
}

/** The largest width (logical px) a raster image may have and still print at ≥ minDpi. */
export function maxWidthForDpi(naturalWidthPx: number, minDpi: number): number {
  return cmToPx((naturalWidthPx / minDpi) * 2.54);
}
