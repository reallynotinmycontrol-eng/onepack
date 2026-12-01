import { describe, expect, it } from "vitest";
import { catalogueImage } from "../catalogue/image";
import { paginate, parseListingQuery } from "../catalogue/params";

describe("catalogueImage", () => {
  it("builds a srcset from an R2 key", () => {
    expect(catalogueImage({ r2Key: "catalogue/abc" }, "Afro Pride", "https://cdn.test/")).toEqual({
      src: "https://cdn.test/catalogue/abc/800.webp",
      srcSet:
        "https://cdn.test/catalogue/abc/400.webp 400w, https://cdn.test/catalogue/abc/800.webp 800w, https://cdn.test/catalogue/abc/1200.webp 1200w",
      thumbSrc: "https://cdn.test/catalogue/abc/400.webp",
      alt: "Afro Pride",
    });
  });
  it("falls back to a full URL, then to null", () => {
    expect(catalogueImage({ url: "https://x/p.webp" }, "x", undefined)).toEqual({
      src: "https://x/p.webp",
      alt: "x",
    });
    expect(catalogueImage({ r2Key: "k" }, "x", undefined)).toBeNull();
    expect(catalogueImage({}, "x", "https://cdn")).toBeNull();
  });
});

describe("parseListingQuery", () => {
  it("accepts valid values", () => {
    expect(parseListingQuery({ sort: "price-asc", page: "3", theme: "africa" })).toEqual({
      sort: "price-asc",
      page: 3,
      theme: "africa",
    });
  });
  it("falls back to defaults on bad input instead of throwing", () => {
    expect(parseListingQuery({ sort: "drop table", page: "-1", theme: "<script>" })).toEqual({
      sort: "newest",
      page: 1,
      theme: undefined,
    });
    expect(parseListingQuery({ page: ["2", "9"] }).page).toBe(2);
  });
});

describe("paginate", () => {
  it("slices pages and clamps out-of-range pages", () => {
    const items = Array.from({ length: 50 }, (_, i) => i);
    expect(paginate(items, 1, 24)).toMatchObject({
      page: 1,
      pageCount: 3,
      total: 50,
      items: items.slice(0, 24),
    });
    expect(paginate(items, 9, 24)).toMatchObject({ page: 3, items: [48, 49] });
    expect(paginate([], 1, 24)).toMatchObject({ page: 1, pageCount: 1, items: [] });
  });
});
