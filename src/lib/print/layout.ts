/**
 * Builds the print SVG for one side from the *sanitised* Fabric JSON stored on the
 * customisation (never from SVG sent by the browser). It reproduces Fabric 7's own
 * geometry, so the print matches what the customer saw in the editor:
 *
 *  - each object is placed by its origin point (left/top + originX/originY), rotated
 *    by `angle` around its centre, then scaled (and flipped);
 *  - text uses Fabric's line metrics: line height = fontSize × 1.13 × lineHeight,
 *    baseline at 1 − 0.222 of a line's own height.
 *
 * Pure function: image data is passed in. The SVG uses the editor's logical pixels
 * (PX_PER_MM per mm) as its viewBox and the 300 DPI pixel size as width/height.
 */
import { canvasSize, type PrintArea } from "@/lib/studio/geometry";
import { fontFamilyFor } from "@/lib/studio/fonts";

export const PRINT_DPI = 300;

/** Fabric 7 text constants (src/shapes/Text/constants.ts). */
const FONT_SIZE_MULT = 1.13;
const FONT_SIZE_FRACTION = 0.222;

export function printPixels(area: PrintArea, dpi = PRINT_DPI) {
  return {
    width: Math.round((area.widthMm / 25.4) * dpi),
    height: Math.round((area.heightMm / 25.4) * dpi),
  };
}

type Obj = Record<string, unknown>;

const n = (v: unknown, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const r = (v: number) => Math.round(v * 1000) / 1000;
const ORIGIN = { left: -0.5, top: -0.5, center: 0, right: 0.5, bottom: 0.5 } as Record<string, number>;

export function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Fabric text box height for `lines` lines. */
export function textHeight(lines: number, fontSize: number, lineHeight: number): number {
  const line = fontSize * FONT_SIZE_MULT;
  return (lines - 1) * line * lineHeight + line;
}

/** SVG transform that puts an object's centre-based drawing where Fabric draws it. */
export function objectTransform(o: Obj, width: number, height: number, strokeWidth: number): string {
  const sx = n(o.scaleX, 1);
  const sy = n(o.scaleY, 1);
  const angle = n(o.angle);
  // Fabric's transformed size includes the (possibly invisible) stroke width.
  const w = (width + strokeWidth) * sx;
  const h = (height + strokeWidth) * sy;
  const dx = (0 - (ORIGIN[String(o.originX)] ?? -0.5)) * w;
  const dy = (0 - (ORIGIN[String(o.originY)] ?? -0.5)) * h;
  const rad = (angle * Math.PI) / 180;
  const cx = n(o.left) + dx * Math.cos(rad) - dy * Math.sin(rad);
  const cy = n(o.top) + dx * Math.sin(rad) + dy * Math.cos(rad);
  const fx = o.flipX === true ? -1 : 1;
  const fy = o.flipY === true ? -1 : 1;
  return `translate(${r(cx)} ${r(cy)}) rotate(${r(angle)}) scale(${r(sx * fx)} ${r(sy * fy)})`;
}

function textSvg(o: Obj): string {
  const family = fontFamilyFor(String(o.fontId)) ?? "Archivo Black";
  const fontSize = n(o.fontSize, 72);
  const lineHeight = n(o.lineHeight, 1.16);
  const lines = String(o.text ?? "").split("\n");
  const width = n(o.width, 1);
  const height = textHeight(lines.length, fontSize, lineHeight);
  const align = o.textAlign === "left" || o.textAlign === "right" ? o.textAlign : "center";
  const x = align === "left" ? -width / 2 : align === "right" ? width / 2 : 0;
  const anchor = align === "left" ? "start" : align === "right" ? "end" : "middle";
  const line = fontSize * FONT_SIZE_MULT;
  const spacing = (n(o.charSpacing) / 1000) * fontSize;
  const tspans = lines
    .map((text, i) => {
      const y = -height / 2 + i * line * lineHeight + line * (1 - FONT_SIZE_FRACTION);
      return `<tspan x="${r(x)}" y="${r(y)}">${escapeXml(text)}</tspan>`;
    })
    .join("");
  return (
    `<g transform="${objectTransform(o, width, height, 1)}" opacity="${r(n(o.opacity, 1))}">` +
    `<text xml:space="preserve" font-family="${escapeXml(family)}" font-size="${r(fontSize)}" ` +
    `fill="${escapeXml(String(o.fill ?? "#111111"))}" text-anchor="${anchor}"` +
    (spacing ? ` letter-spacing="${r(spacing)}"` : "") +
    `>${tspans}</text></g>`
  );
}

function imageSvg(o: Obj, href: string): string {
  const width = n(o.width, 1);
  const height = n(o.height, 1);
  return (
    `<g transform="${objectTransform(o, width, height, 0)}" opacity="${r(n(o.opacity, 1))}">` +
    `<image href="${escapeXml(href)}" x="${r(-width / 2)}" y="${r(-height / 2)}" ` +
    `width="${r(width)}" height="${r(height)}" preserveAspectRatio="none"/></g>`
  );
}

/**
 * @param objects sanitised Fabric objects, bottom layer first
 * @param images data URI per image layer id
 */
export function buildPrintSvg(
  objects: Obj[],
  area: PrintArea,
  images: Map<string, string>,
  dpi = PRINT_DPI,
): string {
  const view = canvasSize(area);
  const px = printPixels(area, dpi);
  const body = objects
    .map((o) => {
      if (o.type === "IText") return textSvg(o);
      if (o.type === "Image") {
        const href = images.get(String(o.layerId));
        if (!href) throw new Error(`Missing image for layer ${String(o.layerId)}`);
        return imageSvg(o, href);
      }
      throw new Error(`Unsupported layer type ${String(o.type)}`);
    })
    .join("");
  // Transparent background; anything outside the print area is clipped by the viewBox.
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${px.width}" height="${px.height}" ` +
    `viewBox="0 0 ${view.width} ${view.height}">${body}</svg>`
  );
}
