import { decode } from "he";

/** Decode HTML entities (&#038; &amp; &#8217; ...). Woo stores titles HTML-encoded. */
export function decodeEntities(input: string): string {
  // Decode twice: some Woo titles are double-encoded (&amp;#038;).
  return decode(decode(input));
}

/** Strip tags and decode entities, collapsing whitespace. */
export function htmlToText(html: string): string {
  return decodeEntities(html.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/** URL slug: lowercase ASCII, hyphen-separated. "Zürich Skyline" → "zurich-skyline". */
export function slugify(input: string): string {
  return decodeEntities(input)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss")
    .replace(/&/g, " and ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Title case for display, keeping words that are already all-caps (e.g. "NYC"). */
export function tidyTitle(input: string): string {
  return decodeEntities(input)
    .replace(/\s+/g, " ")
    .replace(/\s*[-–|:]\s*$/, "")
    .trim()
    .split(" ")
    .map((w) => (w.length > 1 && w === w.toUpperCase() ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

/**
 * Normalised path for redirect matching: no host, leading slash, no trailing
 * slash, lowercase, no query or fragment. "/" stays "/".
 */
export function normalisePath(urlOrPath: string): string {
  let path = urlOrPath;
  try {
    path = new URL(urlOrPath, "https://placeholder.invalid").pathname;
  } catch {
    // keep as-is
  }
  try {
    path = decodeURIComponent(path);
  } catch {
    // malformed escapes: keep raw
  }
  path = path.toLowerCase().replace(/\/{2,}/g, "/");
  if (!path.startsWith("/")) path = `/${path}`;
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return path;
}
