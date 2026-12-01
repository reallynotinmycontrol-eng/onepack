import { describe, expect, it } from "vitest";
import { checkLicensing } from "../licensing";

describe("checkLicensing", () => {
  it.each([
    ["Batman Returns", "Batman"],
    ["Spider-Man Swing", "Spiderman"],
    ["SPIDER MAN city", "Spiderman"],
    ["Harley Davidson Eagle", "Harley-Davidson"],
    ["Rolling Stones Tongue", "Rolling Stones"],
    ["NBA Legends", "NBA"],
    ["Chicago Bulls 23", "NBA: Bulls"],
    ["Lakers Gold", "NBA: Lakers"],
    ["Miami Heat Vice", "NBA: Miami Heat"],
  ])("%s is hidden (%s)", (title, reason) => {
    expect(checkLicensing([title])).toEqual({ hidden: true, reason });
  });

  it.each([
    "Afro Pride",
    "Feel The Heat",
    "Black Magic",
    "Kings Of Africa",
    "Lion Heart",
    "Supermarket Sweep",
  ])("%s is not hidden", (title) => {
    expect(checkLicensing([title]).hidden).toBe(false);
  });

  it("checks tags and categories too, and accepts extra keywords", () => {
    expect(checkLicensing(["Cool Design", "superman"]).hidden).toBe(true);
    expect(checkLicensing(["Galaxy Mouse"], ["Galaxy Mouse"])).toEqual({
      hidden: true,
      reason: "Galaxy Mouse",
    });
  });
});
