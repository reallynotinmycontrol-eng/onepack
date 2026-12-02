import { describe, expect, it } from "vitest";
import type { ListingDetail } from "@/lib/catalogue/queries";
import {
  absoluteUrl,
  breadcrumbJsonLd,
  jsonLdString,
  pagedCanonical,
  productJsonLd,
  storeJsonLd,
} from "../seo";

const base = "https://onepac.shop";

function listing(prices: number[]): ListingDetail {
  return {
    listingId: "l1",
    href: "/p/t-shirt/lion-heart",
    design: { slug: "lion-heart", title: "Lion Heart", number: 12, tags: ["lion", "africa"] },
    theme: { slug: "animal", name: "Animal" },
    garment: { code: "TSHIRT", slug: "t-shirt", name: "T-Shirt" },
    description: null,
    seoTitle: "Lion Heart T-Shirt",
    seoDescription: "Lion Heart printed on a T-shirt.",
    price: { fromRappen: Math.min(...prices), varies: new Set(prices).size > 1 },
    colours: [{ code: "BLACK", name: "Black", hex: "#000" }],
    sizes: ["S", "XL"],
    variants: prices.map((p, i) => ({
      id: `v${i}`,
      colourCode: "BLACK",
      sizeCode: i ? "XL" : "S",
      priceRappen: p,
    })),
    images: [{ src: "https://cdn.example/lion/800.webp", alt: "Lion", colourCode: null }],
    otherGarments: [],
  };
}

describe("structured data", () => {
  it("describes a product with its CHF price", () => {
    const ld = productJsonLd(listing([4999, 4999]), base);
    expect(ld).toMatchObject({
      "@type": "Product",
      name: "Lion Heart T-Shirt",
      url: `${base}/p/t-shirt/lion-heart`,
      image: ["https://cdn.example/lion/800.webp"],
      brand: { name: "ONE·PAC" },
      offers: {
        "@type": "Offer",
        price: "49.99",
        priceCurrency: "CHF",
        availability: "https://schema.org/InStock",
      },
    });
  });

  it("gives a price range when sizes cost different amounts", () => {
    expect(productJsonLd(listing([4999, 5299]), base).offers).toMatchObject({
      "@type": "AggregateOffer",
      lowPrice: "49.99",
      highPrice: "52.99",
      offerCount: 2,
    });
  });

  it("builds breadcrumbs with absolute links, the current page last", () => {
    expect(
      breadcrumbJsonLd(
        [{ href: "/", label: "Home" }, { href: "/shop", label: "Shop" }, { label: "Lion" }],
        base,
      ).itemListElement,
    ).toEqual([
      { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
      { "@type": "ListItem", position: 2, name: "Shop", item: `${base}/shop` },
      { "@type": "ListItem", position: 3, name: "Lion" },
    ]);
  });

  it("names the store and its Zürich address", () => {
    expect(storeJsonLd(base)).toMatchObject({
      "@type": "ClothingStore",
      address: { streetAddress: "Heinrichstrasse 75", postalCode: "8005", addressCountry: "CH" },
    });
  });

  it("can't be broken out of its script tag", () => {
    const s = jsonLdString({ name: "</script><script>alert(1)</script>" });
    expect(s).not.toContain("</script>");
    expect(JSON.parse(s).name).toBe("</script><script>alert(1)</script>");
  });

  it("makes absolute and paginated canonical URLs", () => {
    expect(absoluteUrl("/shop", base)).toBe(`${base}/shop`);
    expect(absoluteUrl("https://cdn.example/x.webp", base)).toBe("https://cdn.example/x.webp");
    expect(pagedCanonical("/shop", 1)).toBe("/shop");
    expect(pagedCanonical("/shop", 3)).toBe("/shop?page=3");
  });
});
