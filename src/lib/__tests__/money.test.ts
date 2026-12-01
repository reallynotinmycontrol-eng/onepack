import { describe, expect, it } from "vitest";
import { formatChf, roundTo5Rappen, vatIncluded } from "../money";

describe("formatChf", () => {
  it("formats Rappen as CHF", () => {
    expect(formatChf(4999).replace(/\s/g, " ")).toBe("CHF 49.99");
    expect(formatChf(3500).replace(/\s/g, " ")).toBe("CHF 35.00");
  });
  it("rejects non-integer amounts", () => {
    expect(() => formatChf(49.99)).toThrow();
  });
});

describe("vatIncluded", () => {
  it("extracts 8.1% VAT from a gross price", () => {
    // 4999 × 810 / 10810 = 374.58… → 375
    expect(vatIncluded(4999, 810, true)).toBe(375);
    expect(vatIncluded(10810, 810, true)).toBe(810);
  });
  it("is zero when not VAT registered", () => {
    expect(vatIncluded(4999, 810, false)).toBe(0);
  });
  it("rejects nonsense rates", () => {
    expect(() => vatIncluded(4999, 8.1, true)).toThrow();
    expect(() => vatIncluded(4999, 10_000, true)).toThrow();
  });
});

describe("roundTo5Rappen", () => {
  it("rounds to the nearest 0.05", () => {
    expect(roundTo5Rappen(4999)).toBe(5000);
    expect(roundTo5Rappen(4997)).toBe(4995);
    expect(roundTo5Rappen(4992)).toBe(4990);
  });
});
