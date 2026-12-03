"use client";

import { mostReadable } from "@/lib/color";
import type { Side } from "@/lib/studio/geometry";

/**
 * 2D T-shirt mock-up with the print laid on top. Used as the preview until the 3D
 * model is available, and as the fallback when WebGL isn't (CLAUDE.md section 6).
 * The print area sits at the same 3:4 ratio as the editor (30 × 40 cm).
 */
export const SHIRT_PATH =
  "M140 20 C160 42 240 42 260 20 L340 52 L392 132 L336 166 L314 140 L314 424 L86 424 L86 140 L64 166 L8 132 L60 52 Z";
const NECK_FRONT = "M140 20 C160 52 240 52 260 20";
const NECK_BACK = "M150 22 C170 32 230 32 250 22";
export const PRINT_AREA = { x: 125, y: 92, width: 150, height: 200 };

export function Mockup({
  side,
  garmentHex,
  printSrc,
  label,
}: {
  side: Side;
  garmentHex: string;
  printSrc: string | null;
  label: string;
}) {
  // A visible outline on light shirts, a subtle one on dark shirts.
  const stroke = mostReadable(garmentHex, ["#111111", "#ffffff"]) === "#111111" ? "#00000033" : "#ffffff40";
  return (
    <figure className="flex flex-col items-center gap-2">
      <svg viewBox="0 0 400 440" className="w-full max-w-64" role="img" aria-label={label}>
        <path d={SHIRT_PATH} fill={garmentHex} stroke={stroke} strokeWidth="3" strokeLinejoin="round" />
        <path d={side === "FRONT" ? NECK_FRONT : NECK_BACK} fill="none" stroke={stroke} strokeWidth="3" />
        {printSrc && <image href={printSrc} {...PRINT_AREA} preserveAspectRatio="xMidYMin meet" />}
      </svg>
      <figcaption className="text-fg-muted text-sm">{label}</figcaption>
    </figure>
  );
}
