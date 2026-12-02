import path from "node:path";
import { renderAsync } from "@resvg/resvg-js";

/** Font files for studio text (assets/fonts, copied next to the server in the Docker image). */
const FONT_FILES = ["ArchivoBlack-Regular.ttf", "BebasNeue-Regular.ttf", "PermanentMarker-Regular.ttf"];

export function fontsDir(): string {
  return process.env.PRINT_FONTS_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "assets/fonts");
}

/**
 * SVG → transparent PNG at the SVG's own pixel size. resvg runs on libuv's thread
 * pool (renderAsync), so a render doesn't block web requests; the queue runs one at a time.
 * No system fonts and no external files: only our fonts and embedded data URIs.
 */
export async function renderPng(svg: string): Promise<{ png: Buffer; width: number; height: number }> {
  const dir = fontsDir();
  const image = await renderAsync(svg, {
    font: {
      // The fonts are copied next to the server (Dockerfile); not traced into the bundle.
      fontFiles: FONT_FILES.map((f) => path.join(/*turbopackIgnore: true*/ dir, f)),
      loadSystemFonts: false,
      defaultFontFamily: "Archivo Black",
    },
    shapeRendering: 2,
    textRendering: 2,
    imageRendering: 0,
  });
  return { png: image.asPng(), width: image.width, height: image.height };
}
