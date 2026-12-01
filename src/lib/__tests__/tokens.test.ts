import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AA_LARGE, AA_TEXT, contrastRatio } from "../color";

// Reads the real token values from globals.css so the test tracks any change to them.
const css = readFileSync(path.resolve(import.meta.dirname, "../../app/globals.css"), "utf8");
const tokens = Object.fromEntries(
  [...css.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{3,6})\b/gi)].map((m) => [m[1], m[2]]),
);

function token(name: string): string {
  const value = tokens[name];
  if (!value) throw new Error(`Token --color-${name} not found in globals.css`);
  return value;
}

// [foreground, background, minimum ratio]
const pairs: [string, string, number][] = [
  ["fg", "bg", AA_TEXT],
  ["fg", "surface", AA_TEXT],
  ["fg", "surface-muted", AA_TEXT],
  ["fg-muted", "bg", AA_TEXT],
  ["fg-muted", "surface", AA_TEXT],
  ["primary", "bg", AA_TEXT],
  ["primary", "surface", AA_TEXT],
  ["primary", "primary-soft", AA_TEXT],
  ["primary-fg", "primary", AA_TEXT],
  ["primary-fg", "primary-hover", AA_TEXT],
  ["success", "success-soft", AA_TEXT],
  ["warning", "warning-soft", AA_TEXT],
  ["danger", "danger-soft", AA_TEXT],
  ["danger", "bg", AA_TEXT],
  ["danger", "surface", AA_TEXT],
  // Non-text: control borders and the focus ring need 3:1.
  ["border-strong", "bg", AA_LARGE],
  ["border-strong", "surface", AA_LARGE],
  ["focus", "bg", AA_LARGE],
  ["focus", "surface", AA_LARGE],
  ["focus", "primary", AA_LARGE],
];

describe("design tokens meet WCAG AA", () => {
  it.each(pairs)("%s on %s ≥ %d:1", (fg, bg, min) => {
    expect(contrastRatio(token(fg), token(bg))).toBeGreaterThanOrEqual(min);
  });
});
