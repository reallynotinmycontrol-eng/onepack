import { describe, expect, it } from "vitest";
import { contrastRatio, mostReadable, parseHex } from "../color";

describe("parseHex", () => {
  it("parses 3- and 6-digit hex", () => {
    expect(parseHex("#fff")).toEqual([255, 255, 255]);
    expect(parseHex("1F3D2B")).toEqual([31, 61, 43]);
  });
  it("rejects anything else", () => {
    expect(() => parseHex("green")).toThrow();
  });
});

describe("contrastRatio", () => {
  it("matches the WCAG reference values", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
    expect(contrastRatio("#ffffff", "#ffffff")).toBe(1);
  });
});

describe("mostReadable", () => {
  // The six garment colours from the seed: text must stay visible on every one.
  it.each([
    ["#111111", "#ffffff"],
    ["#1F3A93", "#ffffff"],
    ["#1E5631", "#ffffff"],
    ["#B3261E", "#ffffff"],
    ["#FFFFFF", "#000000"],
    ["#F5C518", "#000000"],
  ])("picks readable text on %s", (garment, expected) => {
    expect(mostReadable(garment)).toBe(expected);
    expect(contrastRatio(garment, mostReadable(garment))).toBeGreaterThanOrEqual(4.5);
  });
});
