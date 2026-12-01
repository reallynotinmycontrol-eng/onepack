import { describe, expect, it } from "vitest";
import { decodeEntities, htmlToText, normalisePath, slugify, tidyTitle } from "../text";

describe("decodeEntities", () => {
  it("decodes numeric, named and double-encoded entities", () => {
    expect(decodeEntities("Rock &#038; Roll")).toBe("Rock & Roll");
    expect(decodeEntities("Rock &amp;#038; Roll")).toBe("Rock & Roll");
    expect(decodeEntities("Don&#8217;t Stop")).toBe("Don’t Stop");
  });
});

describe("htmlToText", () => {
  it("strips tags and collapses whitespace", () => {
    expect(htmlToText("<p>Full Color<br/>Custom &amp; <b>Hoodie</b></p>\n")).toBe(
      "Full Color Custom & Hoodie",
    );
  });
});

describe("slugify", () => {
  it("makes ASCII slugs", () => {
    expect(slugify("Zürich Skyline")).toBe("zurich-skyline");
    expect(slugify("Rock &#038; Roll!")).toBe("rock-and-roll");
    expect(slugify("  Straße  ")).toBe("strasse");
  });
});

describe("tidyTitle", () => {
  it("capitalises words but keeps acronyms", () => {
    expect(tidyTitle("afro pride")).toBe("Afro Pride");
    expect(tidyTitle("I love NYC -")).toBe("I Love NYC");
  });
});

describe("normalisePath", () => {
  it.each([
    ["https://onepac.shop/product/afro-pride/", "/product/afro-pride"],
    ["https://onepac.shop/Product-Category/Africa/?orderby=price", "/product-category/africa"],
    ["/africa", "/africa"],
    ["https://onepac.shop/", "/"],
    ["https://onepac.shop/z%C3%BCrich/", "/zürich"],
  ])("%s → %s", (input, expected) => {
    expect(normalisePath(input)).toBe(expected);
  });
});
