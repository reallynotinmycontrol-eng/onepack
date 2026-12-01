/**
 * WCAG colour maths. Used by the token contrast test and by the studio to pick
 * readable text on any garment colour (the demo's "invisible text on dark shirts" bug).
 */

export type Rgb = readonly [r: number, g: number, b: number];

export function parseHex(hex: string): Rgb {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`Not a hex colour: "${hex}"`);
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as unknown as Rgb;
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** AA: 4.5:1 for normal text, 3:1 for large text and UI components. */
export const AA_TEXT = 4.5;
export const AA_LARGE = 3;

/** Of the candidates, the one with the highest contrast against the background. */
export function mostReadable(
  background: string,
  candidates: readonly string[] = ["#000000", "#ffffff"],
): string {
  if (candidates.length === 0) throw new Error("No candidate colours");
  return candidates.reduce((best, c) =>
    contrastRatio(background, c) > contrastRatio(background, best) ? c : best,
  );
}
