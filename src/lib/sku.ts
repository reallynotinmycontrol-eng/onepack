/**
 * SKU format (CLAUDE.md section 4): OP-<GARMENT>-<DESIGNNO>-<COLOUR>-<SIZE>
 * e.g. OP-TSHIRT-042-BLACK-M. Studio orders use CUSTOM as the design number.
 */

export const CUSTOM_DESIGN_NO = "CUSTOM";

const CODE = /^[A-Z0-9]+$/;

export interface SkuParts {
  garmentCode: string;
  /** Design number, or null for a studio customisation. */
  designNumber: number | null;
  colourCode: string;
  sizeCode: string;
}

export function formatDesignNumber(n: number): string {
  if (!Number.isInteger(n) || n < 1) throw new Error(`Design number must be a positive integer, got ${n}`);
  return String(n).padStart(3, "0");
}

export function buildSku({ garmentCode, designNumber, colourCode, sizeCode }: SkuParts): string {
  for (const [label, code] of [
    ["garment", garmentCode],
    ["colour", colourCode],
    ["size", sizeCode],
  ] as const) {
    if (!CODE.test(code)) throw new Error(`Invalid ${label} code for SKU: "${code}"`);
  }
  const design = designNumber === null ? CUSTOM_DESIGN_NO : formatDesignNumber(designNumber);
  return `OP-${garmentCode}-${design}-${colourCode}-${sizeCode}`;
}

export function parseSku(sku: string): SkuParts | null {
  const m = /^OP-([A-Z0-9]+)-(\d{3,}|CUSTOM)-([A-Z0-9]+)-([A-Z0-9]+)$/.exec(sku);
  if (!m) return null;
  const [, garmentCode, design, colourCode, sizeCode] = m;
  return {
    garmentCode,
    designNumber: design === CUSTOM_DESIGN_NO ? null : Number(design),
    colourCode,
    sizeCode,
  };
}
