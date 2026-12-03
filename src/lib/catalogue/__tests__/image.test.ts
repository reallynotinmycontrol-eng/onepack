import { describe, expect, it } from "vitest";
import { catalogueImage, catalogueImageBase } from "../image";

describe("catalogue image URLs", () => {
  it("use R2 when configured, local storage in development, nothing in production without R2", () => {
    expect(catalogueImageBase({ R2_PUBLIC_URL: "https://files.onepac.shop", NODE_ENV: "production" })).toBe(
      "https://files.onepac.shop",
    );
    expect(catalogueImageBase({ NODE_ENV: "development" })).toBe("/api/storage/local");
    expect(catalogueImageBase({ NODE_ENV: "production", STORAGE_DRIVER: "local" })).toBe(
      "/api/storage/local",
    );
    expect(catalogueImageBase({ NODE_ENV: "production" })).toBeUndefined();
  });

  it("builds WebP sizes from a stored key", () => {
    expect(catalogueImage({ r2Key: "catalogue/abc" }, "Lion", "/api/storage/local")).toEqual({
      src: "/api/storage/local/catalogue/abc/800.webp",
      srcSet:
        "/api/storage/local/catalogue/abc/400.webp 400w, /api/storage/local/catalogue/abc/800.webp 800w, /api/storage/local/catalogue/abc/1200.webp 1200w",
      thumbSrc: "/api/storage/local/catalogue/abc/400.webp",
      alt: "Lion",
    });
  });
});
