import { describe, expect, it } from "vitest";
import {
  shrinkToFit,
  canvasSize,
  formatCm,
  layerDpi,
  layerDpiRating,
  maxWidthForDpi,
  presetPlacement,
  PX_PER_CM,
} from "../geometry";

const tee = { widthMm: 300, heightMm: 400 };

describe("canvasSize", () => {
  it("maps 30 × 40 cm to a 600 × 800 logical canvas", () => {
    expect(canvasSize(tee)).toEqual({ width: 600, height: 800 });
    expect(PX_PER_CM).toBe(20);
  });
});

describe("presetPlacement", () => {
  it("centres a large print", () => {
    expect(presetPlacement("centre", tee)).toEqual({ centerX: 300, top: 80, width: 480 });
  });
  it("puts left chest on the wearer's left (viewer's right), 9 cm wide", () => {
    const p = presetPlacement("left-chest", tee);
    expect(p.centerX).toBeGreaterThan(300);
    expect(formatCm(p.width)).toBe("9.0 cm");
  });
  it("makes full back nearly the full width", () => {
    expect(presetPlacement("full-back", tee).width).toBeCloseTo(552);
  });
  it("scales left chest down on small print areas", () => {
    const cap = { widthMm: 100, heightMm: 60 };
    expect(presetPlacement("left-chest", cap).width).toBeCloseTo(70);
  });
});

describe("layerDpi", () => {
  it("is pixel width over printed width", () => {
    // 3000 px printed 30 cm wide (600 logical px) = 254 DPI
    expect(layerDpi(3000, 600)).toBe(254);
    expect(layerDpiRating(layerDpi(3000, 600))).toBe("good");
    expect(layerDpiRating(layerDpi(1000, 600))).toBe("blurry"); // 84 DPI
  });
  it("is null (always fine) for vectors", () => {
    expect(layerDpi(null, 600)).toBeNull();
    expect(layerDpiRating(null)).toBe("good");
  });
});

describe("maxWidthForDpi", () => {
  it("gives the widest size that still reaches the DPI", () => {
    const w = maxWidthForDpi(3000, 250);
    expect(layerDpi(3000, w)).toBeGreaterThanOrEqual(249);
    expect(formatCm(w)).toBe("30.5 cm");
  });
});

describe("shrinkToFit", () => {
  it("scales a too-wide layer down to the limit and leaves narrower ones alone", () => {
    expect(shrinkToFit(622, 1, 540)).toBeCloseTo(540 / 622);
    expect(shrinkToFit(622 * 0.5, 0.5, 540)).toBe(0.5);
    expect(shrinkToFit(1080, 2, 540)).toBe(1);
    expect(shrinkToFit(0, 1, 540)).toBe(1);
  });
});
