/**
 * Studio text fonts (CLAUDE.md section 6). Layers store the font *id*; the browser
 * maps it to the next/font family of the current build, and the print job maps it
 * to the real font file. Saved JSON uses the real family name.
 */
export const STUDIO_FONTS = [
  { id: "archivo-black", family: "Archivo Black" },
  { id: "bebas-neue", family: "Bebas Neue" },
  { id: "permanent-marker", family: "Permanent Marker" },
] as const;

export type StudioFontId = (typeof STUDIO_FONTS)[number]["id"];

export function fontFamilyFor(id: string): string | null {
  return STUDIO_FONTS.find((f) => f.id === id)?.family ?? null;
}
