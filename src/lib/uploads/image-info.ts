/**
 * Identify an uploaded image from its first bytes and read its pixel size, without
 * decoding it (sharp is only allowed in background jobs). Supports PNG, JPEG
 * (including EXIF rotation), WEBP (lossy, lossless, extended) and SVG.
 */

export type ImageType = "image/png" | "image/jpeg" | "image/webp" | "image/svg+xml";

export interface ImageInfo {
  type: ImageType;
  /** Displayed size in px (EXIF rotation applied). null for SVGs without a usable size. */
  width: number | null;
  height: number | null;
}

/** How many leading bytes callers should read: enough for large JPEG EXIF blocks. */
export const HEADER_BYTES = 256 * 1024;

export function sniffType(buf: Uint8Array): ImageType | null {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47)
    return "image/png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 12 && ascii(buf, 0, 4) === "RIFF" && ascii(buf, 8, 4) === "WEBP") return "image/webp";
  const head = new TextDecoder().decode(buf.subarray(0, 2048)).replace(/^﻿/, "").trimStart();
  if (/^(<\?xml[\s\S]*?\?>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head))
    return "image/svg+xml";
  return null;
}

export function readImageInfo(buf: Uint8Array): ImageInfo | null {
  const type = sniffType(buf);
  switch (type) {
    case "image/png":
      return buf.length >= 24 ? { type, width: u32be(buf, 16), height: u32be(buf, 20) } : null;
    case "image/jpeg":
      return jpegInfo(buf);
    case "image/webp":
      return webpInfo(buf);
    case "image/svg+xml":
      return svgInfo(buf);
    default:
      return null;
  }
}

// ── JPEG ─────────────────────────────────────────────────────────────────────

function jpegInfo(buf: Uint8Array): ImageInfo | null {
  let orientation = 1;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    if (marker === 0xff) {
      i++; // fill byte
      continue;
    }
    const len = u16be(buf, i + 2);
    if (marker === 0xe1 && ascii(buf, i + 4, 4) === "Exif") orientation = exifOrientation(buf, i + 10) ?? 1;
    // SOF0–SOF15 except DHT (C4), JPG (C8) and DAC (CC) carry the frame size.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = u16be(buf, i + 5);
      const width = u16be(buf, i + 7);
      const rotated = orientation >= 5 && orientation <= 8;
      return { type: "image/jpeg", width: rotated ? height : width, height: rotated ? width : height };
    }
    i += 2 + len;
  }
  return null;
}

function exifOrientation(buf: Uint8Array, tiff: number): number | null {
  if (tiff + 8 > buf.length) return null;
  const little = ascii(buf, tiff, 2) === "II";
  const r16 = (o: number) => (little ? buf[o] | (buf[o + 1] << 8) : (buf[o] << 8) | buf[o + 1]);
  const r32 = (o: number) => (little ? r16(o) + r16(o + 2) * 0x10000 : r16(o) * 0x10000 + r16(o + 2));
  const ifd = tiff + r32(tiff + 4);
  if (ifd + 2 > buf.length) return null;
  const count = r16(ifd);
  for (let n = 0; n < count; n++) {
    const entry = ifd + 2 + n * 12;
    if (entry + 12 > buf.length) return null;
    if (r16(entry) === 0x0112) return r16(entry + 8);
  }
  return null;
}

// ── WEBP ─────────────────────────────────────────────────────────────────────

function webpInfo(buf: Uint8Array): ImageInfo | null {
  const chunk = ascii(buf, 12, 4);
  if (chunk === "VP8 " && buf.length >= 30) {
    return { type: "image/webp", width: u16le(buf, 26) & 0x3fff, height: u16le(buf, 28) & 0x3fff };
  }
  if (chunk === "VP8L" && buf.length >= 25) {
    const bits = buf[21] | (buf[22] << 8) | (buf[23] << 16) | (buf[24] << 24);
    return { type: "image/webp", width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8X" && buf.length >= 30) {
    const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { type: "image/webp", width: w, height: h };
  }
  return null;
}

// ── SVG ──────────────────────────────────────────────────────────────────────

function svgInfo(buf: Uint8Array): ImageInfo {
  const text = new TextDecoder().decode(buf.subarray(0, 64 * 1024));
  const tag = /<svg\b[^>]*>/i.exec(text)?.[0] ?? "";
  const attr = (name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']+)["']`, "i").exec(tag)?.[1];
  const px = (v?: string) => {
    const m = v && /^\s*([\d.]+)\s*(px)?\s*$/i.exec(v);
    return m ? Math.round(Number(m[1])) : null;
  };
  let width = px(attr("width"));
  let height = px(attr("height"));
  const box = attr("viewBox")
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  if ((!width || !height) && box?.length === 4 && box.every(Number.isFinite)) {
    width ??= Math.round(box[2]);
    height ??= Math.round(box[3]);
  }
  return { type: "image/svg+xml", width: width || null, height: height || null };
}

/**
 * SVGs can carry scripts and external references. They are shown through <img>
 * (no scripts run) and printed by resvg (no network), but we still refuse them so
 * nothing active is ever stored or served.
 */
export function svgIsSafe(text: string): boolean {
  return !(
    /<script[\s>]/i.test(text) ||
    /\son[a-z]+\s*=/i.test(text) ||
    /<foreignObject[\s>]/i.test(text) ||
    /(?:href|src)\s*=\s*["']\s*(?:javascript:|https?:|\/\/|data:text\/html)/i.test(text) ||
    /<!ENTITY/i.test(text)
  );
}

// ── Bytes ────────────────────────────────────────────────────────────────────

function ascii(buf: Uint8Array, start: number, len: number): string {
  return String.fromCharCode(...buf.subarray(start, start + len));
}
function u16be(buf: Uint8Array, o: number) {
  return (buf[o] << 8) | buf[o + 1];
}
function u16le(buf: Uint8Array, o: number) {
  return buf[o] | (buf[o + 1] << 8);
}
function u32be(buf: Uint8Array, o: number) {
  return ((buf[o] << 24) >>> 0) + (buf[o + 1] << 16) + (buf[o + 2] << 8) + buf[o + 3];
}
