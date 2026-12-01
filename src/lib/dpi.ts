/**
 * Print resolution rules for the studio (CLAUDE.md section 6).
 * DPI = pixel width ÷ (printed width in cm ÷ 2.54)
 */

export const DPI_GOOD = 250;
export const DPI_MIN = 150;

/** Print file size: 30 × 40 cm at 300 DPI. */
export const PRINT_DPI = 300;
export const PRINT_AREA_CM = { width: 30, height: 40 } as const;
export const PRINT_FILE_PX = {
  width: Math.round((PRINT_AREA_CM.width / 2.54) * PRINT_DPI), // 3543
  height: Math.round((PRINT_AREA_CM.height / 2.54) * PRINT_DPI), // 4724
} as const;

export type DpiRating = "good" | "warning" | "blurry";

export function effectiveDpi(pixelWidth: number, printedWidthCm: number): number {
  if (pixelWidth <= 0 || printedWidthCm <= 0)
    throw new Error("Pixel width and printed width must be positive");
  return Math.floor(pixelWidth / (printedWidthCm / 2.54));
}

export function rateDpi(dpi: number): DpiRating {
  if (dpi >= DPI_GOOD) return "good";
  if (dpi >= DPI_MIN) return "warning";
  return "blurry";
}

/** True if the customer must tick "I accept a blurry print" before adding to cart. */
export function requiresBlurryConsent(layerDpis: readonly number[]): boolean {
  return layerDpis.some((d) => rateDpi(d) === "blurry");
}
