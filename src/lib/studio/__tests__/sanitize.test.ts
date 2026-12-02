import { describe, expect, it } from "vitest";
import { referencedIds, sanitizeSide, StudioInputError } from "../sanitize";

const uploads = new Map([
  ["up1", { id: "up1", url: "https://cdn.test/uploads/up1.png", widthPx: 3000 }],
  ["svg1", { id: "svg1", url: "https://cdn.test/uploads/svg1.svg", widthPx: null }],
]);
const designs = new Map([["d1", { id: "d1", url: "https://cdn.test/catalogue/d1/800.webp" }]]);
const lookups = { uploads, designs };

const text = (extra = {}) => ({
  type: "IText",
  layerId: "t1",
  kind: "text",
  text: "Hello",
  left: 300,
  top: 80,
  width: 200,
  height: 80,
  fontId: "bebas-neue",
  fill: "#FFFFFF",
  ...extra,
});
const image = (extra = {}) => ({
  type: "Image",
  layerId: "i1",
  kind: "image",
  uploadId: "up1",
  width: 3000,
  height: 3000,
  scaleX: 0.2,
  scaleY: 0.2,
  ...extra,
});

describe("sanitizeSide", () => {
  it("keeps known properties and drops everything else", () => {
    const side = sanitizeSide(
      {
        version: "7.4.0",
        objects: [text({ shadow: "evil", clipPath: { type: "Rect" }, filters: [1], onclick: "x" })],
      },
      lookups,
    );
    const [o] = side.fabricJson.objects;
    expect(o).toMatchObject({
      type: "IText",
      text: "Hello",
      fontFamily: "Bebas Neue",
      fontId: "bebas-neue",
      fill: "#ffffff",
    });
    for (const k of ["shadow", "clipPath", "filters", "onclick"]) expect(o).not.toHaveProperty(k);
    expect(side.layers).toEqual([{ layerId: "t1", kind: "text", dpi: null, text: "Hello" }]);
  });

  it("takes image sources from our records, never from the client", () => {
    const side = sanitizeSide(
      { objects: [image({ src: "http://169.254.169.254/latest/meta-data" })] },
      lookups,
    );
    expect(side.fabricJson.objects[0].src).toBe("https://cdn.test/uploads/up1.png");
    expect(side.uploadIds).toEqual(["up1"]);
  });

  it("recomputes DPI from the server-measured width", () => {
    // 3000 px shown at 600 logical px (30 cm) = 254 DPI, whatever the client claims.
    const side = sanitizeSide({ objects: [image({ dpi: 9999 })] }, lookups);
    expect(side.layers[0].dpi).toBe(254);
    expect(side.minDpi).toBe(254);
    const blurry = sanitizeSide({ objects: [image({ scaleX: 0.5 })] }, lookups); // 75 cm-ish → low
    expect(blurry.minDpi).toBeLessThan(150);
  });

  it("treats SVG uploads and ready-made designs as having no DPI limit", () => {
    const side = sanitizeSide(
      {
        objects: [
          image({ uploadId: "svg1" }),
          { type: "Image", layerId: "d", kind: "design", designId: "d1", width: 800, height: 800 },
        ],
      },
      lookups,
    );
    expect(side.minDpi).toBeNull();
    expect(side.fabricJson.objects[1].src).toBe("https://cdn.test/catalogue/d1/800.webp");
  });

  it("clamps silly numbers and falls back on unknown fonts and colours", () => {
    const [o] = sanitizeSide(
      { objects: [text({ fontSize: 1e9, left: -1e9, fontId: "comic-sans", fill: "red" })] },
      lookups,
    ).fabricJson.objects;
    expect(o).toMatchObject({ fontSize: 600, left: -1200, fontId: "archivo-black", fill: "#111111" });
  });

  it("drops empty text and refuses unknown uploads, types and duplicate ids", () => {
    expect(sanitizeSide({ objects: [text({ text: "   " })] }, lookups).fabricJson.objects).toEqual([]);
    const err = (objects: unknown[]) => {
      try {
        sanitizeSide({ objects }, lookups);
      } catch (e) {
        return (e as StudioInputError).code;
      }
    };
    expect(err([image({ uploadId: "nope" })])).toBe("UPLOAD_NOT_READY");
    expect(err([{ type: "Rect", layerId: "r", kind: "text" }])).toBe("BAD_LAYER");
    expect(err([text(), text()])).toBe("BAD_LAYER");
    expect(err(Array.from({ length: 21 }, (_, i) => text({ layerId: `t${i}` })))).toBe("TOO_MANY_LAYERS");
  });
});

describe("referencedIds", () => {
  it("collects upload and design ids, ignoring junk", () => {
    expect(referencedIds({ objects: [image(), { designId: "d1" }, { uploadId: "../etc" }, null] })).toEqual({
      uploadIds: ["up1"],
      designIds: ["d1"],
    });
  });
});
