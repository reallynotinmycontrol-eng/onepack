import { describe, expect, it } from "vitest";
import { buildPrintSvg, escapeXml, objectTransform, printPixels, textHeight } from "../layout";
import { storageKeyFor } from "../job";

const AREA = { widthMm: 300, heightMm: 400 };

describe("print layout", () => {
  it("prints 30 × 40 cm at 300 DPI as 3543 × 4724 px over the 600 × 800 editor canvas", () => {
    expect(printPixels(AREA)).toEqual({ width: 3543, height: 4724 });
    const svg = buildPrintSvg([], AREA, new Map());
    expect(svg).toContain('width="3543" height="4724" viewBox="0 0 600 800"');
  });

  it("places objects by their origin like Fabric", () => {
    // Centre/top origin, no rotation: the centre is half the scaled height below `top`.
    expect(
      objectTransform(
        { left: 300, top: 80, originX: "center", originY: "top", scaleX: 2, scaleY: 2 },
        100,
        50,
        0,
      ),
    ).toBe("translate(300 130) rotate(0) scale(2 2)");
    // Left/top origin rotated 90°: the centre swings to the left of the origin point.
    expect(
      objectTransform({ left: 100, top: 100, originX: "left", originY: "top", angle: 90 }, 40, 20, 0),
    ).toBe("translate(90 120) rotate(90) scale(1 1)");
    // Flips become negative scales.
    expect(objectTransform({ originX: "center", originY: "center", flipX: true }, 10, 10, 0)).toContain(
      "scale(-1 1)",
    );
  });

  it("uses Fabric's text metrics", () => {
    expect(textHeight(1, 100, 1.16)).toBeCloseTo(113);
    expect(textHeight(2, 100, 1.16)).toBeCloseTo(113 * 1.16 + 113);
    const svg = buildPrintSvg(
      [
        {
          type: "IText",
          text: "Hello\n<World> & co",
          fontId: "bebas-neue",
          fontSize: 100,
          lineHeight: 1,
          width: 300,
          textAlign: "left",
          fill: "#ffffff",
          left: 300,
          top: 0,
          originX: "center",
          originY: "top",
        },
      ],
      AREA,
      new Map(),
    );
    expect(svg).toContain('font-family="Bebas Neue"');
    expect(svg).toContain('text-anchor="start"');
    expect(svg).toContain("&#60;World&#62; &#38; co");
    // Baseline of line 1: −H/2 + 113 × (1 − 0.222).
    const h = textHeight(2, 100, 1);
    expect(svg).toContain(`y="${Math.round((-h / 2 + 113 * 0.778) * 1000) / 1000}"`);
  });

  it("refuses unknown layers and missing images", () => {
    expect(() => buildPrintSvg([{ type: "Path" }], AREA, new Map())).toThrow(/Unsupported/);
    expect(() => buildPrintSvg([{ type: "Image", layerId: "a" }], AREA, new Map())).toThrow(/Missing image/);
    expect(escapeXml(`"'`)).toBe("&#34;&#39;");
  });

  it("recognises our own storage URLs, nothing else", () => {
    expect(storageKeyFor("/api/storage/local/uploads/a.png")).toBe("uploads/a.png");
    expect(storageKeyFor("https://cdn.onepac.shop/designs/x/800.webp", "https://cdn.onepac.shop/")).toBe(
      "designs/x/800.webp",
    );
    expect(storageKeyFor("https://evil.example/x.png", "https://cdn.onepac.shop")).toBeNull();
  });
});
