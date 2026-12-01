import { describe, expect, it } from "vitest";
import { PRINT_FILE_PX, effectiveDpi, rateDpi, requiresBlurryConsent } from "../dpi";

describe("print file size", () => {
  it("is 3543 × 4724 px (30 × 40 cm at 300 DPI)", () => {
    expect(PRINT_FILE_PX).toEqual({ width: 3543, height: 4724 });
  });
});

describe("effectiveDpi", () => {
  it("computes px ÷ (cm ÷ 2.54)", () => {
    expect(effectiveDpi(3543, 30)).toBe(299);
    expect(effectiveDpi(1000, 25.4)).toBe(100);
  });
  it("rejects zero sizes", () => {
    expect(() => effectiveDpi(0, 10)).toThrow();
    expect(() => effectiveDpi(100, 0)).toThrow();
  });
});

describe("rateDpi", () => {
  it.each([
    [300, "good"],
    [250, "good"],
    [249, "warning"],
    [150, "warning"],
    [149, "blurry"],
  ] as const)("%i DPI is %s", (dpi, rating) => {
    expect(rateDpi(dpi)).toBe(rating);
  });
});

describe("requiresBlurryConsent", () => {
  it("is true only when some layer is under 150 DPI", () => {
    expect(requiresBlurryConsent([300, 200])).toBe(false);
    expect(requiresBlurryConsent([300, 149])).toBe(true);
    expect(requiresBlurryConsent([])).toBe(false);
  });
});
