import { describe, expect, it } from "vitest";
import { withQuery } from "../catalogue/listing-controls";

describe("withQuery", () => {
  it("drops defaults and empty values", () => {
    expect(withQuery("/shop", { sort: "newest", page: 1, theme: undefined })).toBe("/shop");
    expect(withQuery("/shop", { sort: "name", page: 2, theme: "africa" })).toBe(
      "/shop?sort=name&page=2&theme=africa",
    );
  });
});
