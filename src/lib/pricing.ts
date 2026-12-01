/**
 * Catalogue prices. Server-side only by convention (CLAUDE.md rule 5.1): the
 * browser may display these numbers but never sends them back. The cart and
 * checkout recompute from IDs.
 *
 * Unit price = garment base price + variant adjustment (both VAT-inclusive Rappen).
 */
import { assertRappen } from "./money";

export function unitPriceRappen(basePriceRappen: number, priceDeltaRappen: number): number {
  const price = basePriceRappen + priceDeltaRappen;
  assertRappen(price);
  if (price < 0) throw new Error(`Negative price: base ${basePriceRappen} + delta ${priceDeltaRappen}`);
  return price;
}

export interface PriceRange {
  /** Lowest unit price over the active variants. */
  fromRappen: number;
  /** True when sizes or colours cost different amounts (show "from"). */
  varies: boolean;
}

export function priceRange(basePriceRappen: number, deltas: readonly number[]): PriceRange {
  if (deltas.length === 0) return { fromRappen: unitPriceRappen(basePriceRappen, 0), varies: false };
  const min = Math.min(...deltas);
  const max = Math.max(...deltas);
  return { fromRappen: unitPriceRappen(basePriceRappen, min), varies: min !== max };
}
