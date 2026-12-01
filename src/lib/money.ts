/** Money helpers. All amounts are integer Rappen (CHF minor units). */

const chf = new Intl.NumberFormat("de-CH", { style: "currency", currency: "CHF" });

/** 4999 → "CHF 49.99" */
export function formatChf(rappen: number): string {
  assertRappen(rappen);
  return chf.format(rappen / 100);
}

export function assertRappen(value: number): void {
  if (!Number.isSafeInteger(value)) throw new Error(`Amount must be an integer in Rappen, got ${value}`);
}

/**
 * VAT contained in a VAT-inclusive gross amount, rounded to the nearest Rappen.
 * gross × rate / (1 + rate), with rate given in basis points (810 = 8.1%).
 * Returns 0 if the business is not VAT registered.
 */
export function vatIncluded(grossRappen: number, rateBasisPoints: number, registered: boolean): number {
  assertRappen(grossRappen);
  if (!registered || rateBasisPoints <= 0) return 0;
  if (!Number.isInteger(rateBasisPoints) || rateBasisPoints >= 10_000) {
    throw new Error(`VAT rate must be integer basis points below 10000, got ${rateBasisPoints}`);
  }
  return Math.round((grossRappen * rateBasisPoints) / (10_000 + rateBasisPoints));
}

/**
 * Round to the nearest 5 Rappen (Swiss cash rounding). Not applied to card payments
 * by default; exposed for display or settings that need it.
 */
export function roundTo5Rappen(rappen: number): number {
  assertRappen(rappen);
  return Math.round(rappen / 5) * 5;
}
