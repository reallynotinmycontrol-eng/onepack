/**
 * The print-file job: one transparent PNG per printed side, 300 DPI, after payment
 * (CLAUDE.md section 6). Runs in the job queue with concurrency 1, never in a request.
 */
import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import { LOCAL_ROUTE } from "@/lib/storage/constants";
import { buildPrintSvg } from "./layout";
import { renderPng } from "./render";

export const printJob = z.object({ sideId: z.string().min(1).max(40) });
export type PrintJob = z.infer<typeof printJob>;

export interface PrintStorage {
  get(key: string): Promise<Uint8Array>;
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
}

export interface PrintDeps {
  storage: PrintStorage;
  /** Public base URL of R2 (catalogue artwork lives there), if any. */
  publicBase?: string;
  /** Fetch a remote image (catalogue artwork not on our storage). */
  fetchImage?: (url: string) => Promise<Uint8Array>;
  /** Convert a WebP to PNG (resvg can't embed WebP). */
  webpToPng: (webp: Uint8Array) => Promise<Uint8Array>;
}

const MAX_IMAGE_BYTES = 40 * 1024 * 1024;

function sniff(buf: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | "image/svg+xml" | null {
  const b = Buffer.from(buf.subarray(0, 16));
  if (b[0] === 0x89 && b.toString("latin1", 1, 4) === "PNG") return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  const head = Buffer.from(buf.subarray(0, 512)).toString("utf8").trimStart();
  if (head.startsWith("<?xml") || head.startsWith("<svg")) return "image/svg+xml";
  return null;
}

async function dataUri(buf: Uint8Array, deps: PrintDeps): Promise<string> {
  if (buf.byteLength > MAX_IMAGE_BYTES) throw new Error("Image is too large to print");
  let type = sniff(buf);
  if (!type) throw new Error("Unsupported image format");
  if (type === "image/webp") {
    buf = await deps.webpToPng(buf);
    type = "image/png";
  }
  return `data:${type};base64,${Buffer.from(buf).toString("base64")}`;
}

/** Our own storage key behind a stored URL, if it is ours. */
export function storageKeyFor(url: string, publicBase?: string): string | null {
  if (url.startsWith(`${LOCAL_ROUTE}/`)) return url.slice(LOCAL_ROUTE.length + 1).split("?")[0];
  const base = publicBase?.replace(/\/+$/, "");
  if (base && url.startsWith(`${base}/`)) return url.slice(base.length + 1).split("?")[0];
  return null;
}

async function loadUrl(url: string, deps: PrintDeps): Promise<Uint8Array> {
  const key = storageKeyFor(url, deps.publicBase);
  if (key) return deps.storage.get(key);
  if (!/^https:\/\//.test(url) || !deps.fetchImage) throw new Error(`Can't load ${url}`);
  return deps.fetchImage(url);
}

export type PrintResult = "rendered" | "skipped";

export async function handlePrintJob(db: PrismaClient, deps: PrintDeps, data: unknown): Promise<PrintResult> {
  const { sideId } = printJob.parse(data);
  const side = await db.customisationSide.findUnique({
    where: { id: sideId },
    include: {
      customisation: {
        select: {
          id: true,
          garment: { select: { printAreas: { select: { side: true, widthMm: true, heightMm: true } } } },
          uploads: { select: { id: true, r2Key: true } },
        },
      },
    },
  });
  if (!side || (side.printFileStatus === "DONE" && side.printFileUrl)) return "skipped";
  const area = side.customisation.garment.printAreas.find((a) => a.side === side.side);
  if (!area) throw new Error(`No print area for ${side.side}`);

  await db.customisationSide.update({
    where: { id: side.id },
    data: { printFileStatus: "RENDERING", printFileError: null },
  });
  try {
    const objects = ((side.fabricJson as { objects?: unknown[] })?.objects ?? []) as Record<
      string,
      unknown
    >[];
    const uploads = new Map(side.customisation.uploads.map((u) => [u.id, u.r2Key]));
    const designIds = objects.filter((o) => o.kind === "design").map((o) => String(o.designId));
    const designs = new Map(
      (
        await db.design.findMany({
          where: { id: { in: designIds } },
          select: { id: true, artworkUrl: true, previewUrl: true },
        })
      ).map((d) => [d.id, d.artworkUrl ?? d.previewUrl]),
    );

    const images = new Map<string, string>();
    for (const o of objects) {
      if (o.type !== "Image") continue;
      let bytes: Uint8Array;
      if (o.kind === "image") {
        const key = uploads.get(String(o.uploadId));
        if (!key) throw new Error("An uploaded image of this design is missing");
        bytes = await deps.storage.get(key);
      } else {
        // TODO(onepac): print-ready originals; until then the design's preview image is used.
        const url = designs.get(String(o.designId));
        if (!url) throw new Error("A ready-made design of this order no longer has artwork");
        bytes = await loadUrl(url, deps);
      }
      images.set(String(o.layerId), await dataUri(bytes, deps));
    }

    const svg = buildPrintSvg(objects, area, images);
    const { png, width, height } = await renderPng(svg);
    const key = `print-files/${side.customisation.id}/${side.side.toLowerCase()}-${randomBytes(6).toString("hex")}.png`;
    await deps.storage.put(key, png, "image/png");
    await db.customisationSide.update({
      where: { id: side.id },
      data: { printFileStatus: "DONE", printFileUrl: key, printFileError: null },
    });
    console.log(`[print] ${side.customisation.id} ${side.side}: ${width}×${height}, ${png.byteLength} bytes`);
    return "rendered";
  } catch (err) {
    await db.customisationSide.update({
      where: { id: side.id },
      data: {
        printFileStatus: "FAILED",
        printFileError: (err instanceof Error ? err.message : String(err)).slice(0, 300),
      },
    });
    throw err;
  }
}
