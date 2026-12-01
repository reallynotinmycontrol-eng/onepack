import { describe, expect, it } from "vitest";
import { buildSku, formatDesignNumber, parseSku } from "../sku";

describe("buildSku", () => {
  it("builds the OP-<GARMENT>-<DESIGNNO>-<COLOUR>-<SIZE> format", () => {
    expect(buildSku({ garmentCode: "TSHIRT", designNumber: 42, colourCode: "BLACK", sizeCode: "M" })).toBe(
      "OP-TSHIRT-042-BLACK-M",
    );
  });
  it("uses CUSTOM for studio items", () => {
    expect(buildSku({ garmentCode: "TSHIRT", designNumber: null, colourCode: "WHITE", sizeCode: "XL" })).toBe(
      "OP-TSHIRT-CUSTOM-WHITE-XL",
    );
  });
  it("rejects codes that would break the format", () => {
    expect(() =>
      buildSku({ garmentCode: "T-SHIRT", designNumber: 1, colourCode: "BLACK", sizeCode: "M" }),
    ).toThrow();
    expect(() =>
      buildSku({ garmentCode: "TSHIRT", designNumber: 1, colourCode: "black", sizeCode: "M" }),
    ).toThrow();
  });
  it("round-trips through parseSku", () => {
    const parts = { garmentCode: "HOODIEF", designNumber: 1234, colourCode: "YELLOW", sizeCode: "S" };
    expect(parseSku(buildSku(parts))).toEqual(parts);
    expect(parseSku("not-a-sku")).toBeNull();
  });
});

describe("formatDesignNumber", () => {
  it("pads to 3 digits", () => {
    expect(formatDesignNumber(7)).toBe("007");
    expect(formatDesignNumber(120)).toBe("120");
  });
  it("rejects zero and fractions", () => {
    expect(() => formatDesignNumber(0)).toThrow();
    expect(() => formatDesignNumber(1.5)).toThrow();
  });
});
