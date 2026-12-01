import { decodeEntities, tidyTitle } from "./text";

/** Garment codes, matching Garment.code in the database. */
export type GarmentCode = "TSHIRT" | "HOODIEF" | "HOODIEB" | "SWEAT" | "SLEEVELESS" | "CAP";

export interface ParsedTitle {
  garment: GarmentCode;
  design: string;
}

/**
 * Marketing prefixes found in Woo titles, removed before parsing.
 * e.g. "DTG / DTF Print On Demand T-Shirt Afro Pride".
 */
const PREFIXES = [
  /^\s*dtg\s*\/\s*dtf\s*/i,
  /^\s*(?:custom\s+)?print[\s-]+on[\s-]+demand\s*/i,
  /^\s*full\s+colou?r\s+custom\s+/i,
  /^\s*custom\s+/i,
];

/**
 * Garment phrases, most specific first. Hoodie back must come before hoodie.
 * Each regex matches the garment words only, so the rest of the title is the design.
 */
const GARMENTS: [GarmentCode, RegExp][] = [
  // Note: no \b after ")" — a word boundary never matches between ")" and a space.
  [
    "HOODIEB",
    /\bhood(?:ie|y)\s*(?:\(\s*back\s*\)|[-–]?\s*back\b(?:\s*print\b)?)|\bback(?:\s*print)?\s+hood(?:ie|y)\b/i,
  ],
  ["HOODIEF", /\bhood(?:ie|y)(?:\s*\(\s*front\s*\)|\s*[-–]?\s*front\b(?:\s*print\b)?|\b)/i],
  ["SWEAT", /\bsweat\s*-?\s*shirt\b|\bcrew\s*neck\b|\bpullover\b/i],
  ["SLEEVELESS", /\bsleeveless(?:\s*(?:shirt|t-?shirt|top))?\b|\btank\s*-?\s*top\b/i],
  ["TSHIRT", /\bt\s*-?\s*shirts?\b|\btee\b/i],
  ["CAP", /\b(?:baseball\s+|snapback\s+|trucker\s+)?(?:cap|hat)\b/i],
];

/** Words left over around the garment that are not part of the design name. */
const NOISE = /\b(?:printing|printed|print|design|unisex|men'?s|women'?s|with|for)\b/gi;

/**
 * Split a Woo product title into garment + design name.
 * Returns null if no garment can be found or nothing is left for the design.
 */
export function parseTitle(rawTitle: string): ParsedTitle | null {
  let title = decodeEntities(rawTitle).replace(/\s+/g, " ").trim();
  for (const p of PREFIXES) title = title.replace(p, "");

  for (const [garment, re] of GARMENTS) {
    const m = re.exec(title);
    if (!m) continue;
    const after = title.slice(m.index + m[0].length);
    const before = title.slice(0, m.index);
    // The design normally follows the garment ("T-Shirt Afro Pride"); fall back to the part before it.
    const candidate = clean(after) || clean(before);
    if (!candidate) return null;
    return { garment, design: tidyTitle(candidate) };
  }
  return null;
}

function clean(s: string): string {
  return s
    .replace(NOISE, " ")
    .replace(/^[\s\-–|:,/]+|[\s\-–|:,/]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Grouping key for design names: case, punctuation and accents don't matter. */
export function designKey(name: string): string {
  return decodeEntities(name)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "");
}
