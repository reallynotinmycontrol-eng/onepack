/**
 * The print file must match what the customer saw. The same layers are drawn by real
 * Fabric.js in Chromium (the editor) and by our SVG + resvg print path; the inked areas
 * must line up to within half a millimetre and overlap almost entirely.
 */
import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { buildPrintSvg } from "../src/lib/print/layout";
import { renderPng } from "../src/lib/print/render";

const AREA = { widthMm: 300, heightMm: 400 };
const FONTS = {
  "Archivo Black": "ArchivoBlack-Regular.ttf",
  "Bebas Neue": "BebasNeue-Regular.ttf",
  "Permanent Marker": "PermanentMarker-Regular.ttf",
};
const FONT_IDS: Record<string, string> = {
  "Archivo Black": "archivo-black",
  "Bebas Neue": "bebas-neue",
  "Permanent Marker": "permanent-marker",
};

type Layer =
  | { kind: "text"; text: string; props: Record<string, unknown> }
  | { kind: "image"; props: Record<string, unknown> };

const CASES: [string, Layer][] = [
  [
    "centred text, as the studio adds it",
    {
      kind: "text",
      text: "WEAR YOUR STORY",
      props: {
        fontFamily: "Archivo Black",
        fontSize: 48,
        left: 300,
        top: 80,
        originX: "center",
        originY: "top",
        textAlign: "center",
        fill: "#1f3d2b",
      },
    },
  ],
  [
    "rotated, scaled two-line text with letter spacing",
    {
      kind: "text",
      text: "Print your\nstory",
      props: {
        fontFamily: "Bebas Neue",
        fontSize: 90,
        left: 280,
        top: 300,
        originX: "center",
        originY: "top",
        angle: 17,
        scaleX: 1.4,
        scaleY: 1.2,
        charSpacing: 120,
        lineHeight: 0.9,
        textAlign: "left",
        fill: "#c0392b",
      },
    },
  ],
  [
    "flipped, rotated text with a left/top origin",
    {
      kind: "text",
      text: "Zürich",
      props: {
        fontFamily: "Permanent Marker",
        fontSize: 64,
        left: 150,
        top: 500,
        originX: "left",
        originY: "top",
        angle: -32,
        flipX: true,
        textAlign: "right",
        fill: "#000000",
      },
    },
  ],
  [
    "rotated, flipped image with a left/top origin",
    {
      kind: "image",
      props: {
        left: 120,
        top: 200,
        originX: "left",
        originY: "top",
        angle: -20,
        scaleX: 1.5,
        scaleY: 0.8,
        flipY: true,
      },
    },
  ],
  [
    "image at the left-chest preset (centre/top)",
    {
      kind: "image",
      props: { left: 432, top: 60, originX: "center", originY: "top", scaleX: 0.75, scaleY: 0.75, angle: 5 },
    },
  ],
];

/** Bounding box (editor px) and a 600 × 800 coverage mask of the inked pixels. */
async function ink(png: Buffer) {
  const { data, info } = await sharp(png)
    .ensureAlpha()
    .resize(600, 800, { fit: "fill", kernel: "linear" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const mask = new Uint8Array(600 * 800);
  let minX = 600,
    minY = 800,
    maxX = -1,
    maxY = -1;
  for (let i = 0; i < 600 * 800; i++) {
    if (data[i * info.channels + 3] > 127) {
      mask[i] = 1;
      const x = i % 600,
        y = Math.floor(i / 600);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  return { box: { minX, minY, maxX, maxY }, mask };
}

function overlap(a: Uint8Array, b: Uint8Array) {
  let both = 0,
    either = 0;
  for (let i = 0; i < a.length; i++) {
    both += a[i] & b[i];
    either += a[i] | b[i];
  }
  return both / either;
}

test.describe("print file matches the editor", () => {
  test.skip(({ isMobile }) => isMobile, "one browser is enough");

  for (const [name, layer] of CASES) {
    test(name, async ({ page }) => {
      const fontFaces = await Promise.all(
        Object.entries(FONTS).map(async ([family, file]) => {
          const b64 = (await readFile(path.resolve("assets/fonts", file))).toString("base64");
          return `@font-face{font-family:"${family}";src:url(data:font/ttf;base64,${b64}) format("truetype");}`;
        }),
      );
      // A 200 × 120 picture with an off-centre notch, so flips and rotations are visible.
      const picture = await sharp({ create: { width: 200, height: 120, channels: 4, background: "#2255cc" } })
        .composite([
          {
            input: {
              create: { width: 60, height: 60, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
            },
            left: 140,
            top: 0,
          },
        ])
        .png()
        .toBuffer();
      const pictureUrl = `data:image/png;base64,${picture.toString("base64")}`;

      await page.setContent(`<style>${fontFaces.join("")}</style><body></body>`);
      await page.addScriptTag({ path: path.resolve("node_modules/fabric/dist/index.min.js") });
      const result = await page.evaluate(
        async ({ layer, pictureUrl, families }) => {
          for (const f of families) await document.fonts.load(`40px "${f}"`, "AÜz");
          // @ts-expect-error global from the UMD bundle
          const fabric = window.fabric;
          const canvas = new fabric.StaticCanvas(undefined, {
            width: 600,
            height: 800,
            enableRetinaScaling: false,
          });
          const obj =
            layer.kind === "text"
              ? new fabric.IText(layer.text, layer.props)
              : await fabric.FabricImage.fromURL(pictureUrl, {}, layer.props);
          canvas.add(obj);
          canvas.renderAll();
          return {
            png: canvas.toDataURL({ format: "png", multiplier: 2 }),
            width: obj.width as number,
            height: obj.height as number,
          };
        },
        { layer, pictureUrl, families: Object.keys(FONTS) },
      );

      // The same layer as the studio stores it after sanitising.
      const p = layer.props;
      const stored: Record<string, unknown> =
        layer.kind === "text"
          ? {
              type: "IText",
              kind: "text",
              layerId: "t",
              text: layer.text,
              fontId: FONT_IDS[p.fontFamily as string],
              ...p,
              width: result.width,
              height: result.height,
            }
          : { type: "Image", kind: "image", layerId: "i", ...p, width: result.width, height: result.height };
      const svg = buildPrintSvg([stored], AREA, new Map([["i", pictureUrl]]));
      const print = await renderPng(svg);
      expect([print.width, print.height]).toEqual([3543, 4724]);

      const editor = await ink(Buffer.from(result.png.split(",")[1], "base64"));
      const printed = await ink(print.png);
      for (const k of ["minX", "minY", "maxX", "maxY"] as const) {
        // 1 editor px = 0.5 mm; allow 1.5 px for glyph rasterising differences.
        expect(
          Math.abs(editor.box[k] - printed.box[k]),
          `${k}: editor ${editor.box[k]}, print ${printed.box[k]}`,
        ).toBeLessThanOrEqual(1.5);
      }
      expect(overlap(editor.mask, printed.mask)).toBeGreaterThan(layer.kind === "text" ? 0.85 : 0.95);
    });
  }
});
