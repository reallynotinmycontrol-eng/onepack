import { describe, expect, it } from "vitest";
import { studioDesign, usedSides } from "../schema";

const side = (n: number) => ({
  fabricJson: { version: "7.4.0", objects: [] },
  layers: Array.from({ length: n }, (_, i) => ({
    layerId: `l${i}`,
    kind: "text" as const,
    dpi: null,
    text: "Hi",
  })),
});

describe("studioDesign", () => {
  it("accepts a front-only design and reports used sides", () => {
    const d = studioDesign.parse({
      garmentCode: "TSHIRT",
      colourCode: "BLACK",
      sides: { FRONT: side(1) },
      lowDpiAccepted: false,
    });
    expect(usedSides(d)).toEqual(["FRONT"]);
  });
  it("rejects an empty design, too many layers and oversized JSON", () => {
    const base = { garmentCode: "TSHIRT", colourCode: "BLACK", lowDpiAccepted: false };
    expect(studioDesign.safeParse({ ...base, sides: {} }).success).toBe(false);
    expect(studioDesign.safeParse({ ...base, sides: { FRONT: side(21) } }).success).toBe(false);
    const huge = { fabricJson: { blob: "x".repeat(300_000) }, layers: side(1).layers };
    expect(studioDesign.safeParse({ ...base, sides: { BACK: huge } }).success).toBe(false);
  });
  it("rejects injected codes", () => {
    expect(
      studioDesign.safeParse({
        garmentCode: "TSHIRT'; --",
        colourCode: "BLACK",
        sides: { FRONT: side(1) },
        lowDpiAccepted: false,
      }).success,
    ).toBe(false);
  });
});
