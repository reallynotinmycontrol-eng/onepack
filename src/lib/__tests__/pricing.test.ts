import { describe, expect, it } from "vitest";
import { priceRange, unitPriceRappen } from "../pricing";

describe("unitPriceRappen", () => {
  it("adds the variant delta to the base price", () => {
    expect(unitPriceRappen(4999, 0)).toBe(4999);
    expect(unitPriceRappen(4999, 200)).toBe(5199);
  });
  it("rejects fractions and negative results", () => {
    expect(() => unitPriceRappen(49.99, 0)).toThrow();
    expect(() => unitPriceRappen(100, -200)).toThrow();
  });
});

describe("priceRange", () => {
  it("is a single price when all variants cost the same", () => {
    expect(priceRange(4999, [0, 0, 0])).toEqual({ fromRappen: 4999, varies: false });
  });
  it("starts from the cheapest variant and flags variation", () => {
    expect(priceRange(4999, [200, 0, 500])).toEqual({ fromRappen: 4999, varies: true });
  });
  it("falls back to the base price without variants", () => {
    expect(priceRange(3500, [])).toEqual({ fromRappen: 3500, varies: false });
  });
});
