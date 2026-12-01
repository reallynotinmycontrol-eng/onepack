import type { Snapshot } from "../../woo-schema";
import { snapshotSchema } from "../../woo-schema";

/**
 * A small synthetic WooCommerce snapshot covering the awkward cases we expect in
 * the real shop: hoodie-front products with theme slugs, duplicates, licensed
 * brands, HTML entities, unparseable titles, drafts, sub-categories and pages.
 */
const base = "https://onepac.shop";
const img = (n: string, alt = "") => ({ id: 1, src: `${base}/wp-content/uploads/${n}.jpg`, alt });
const cat = (id: number, name: string, slug: string, parent = 0) => ({ id, name, slug, parent, count: 0 });

const product = (
  id: number,
  name: string,
  slug: string,
  categories: number[],
  extra: Partial<Snapshot["products"][number]> = {},
) => ({
  id,
  name,
  slug,
  permalink: `${base}/product/${slug}/`,
  type: "variable",
  status: "publish",
  description: "<p>Full Color Custom Hoodie Printing</p>",
  short_description: "",
  price: "49.99",
  regular_price: "49.99",
  categories: categories.map((c) => ({ id: c, name: String(c), slug: String(c) })),
  tags: [],
  images: [img(`p${id}`)],
  attributes: [],
  variations: [],
  ...extra,
});

export const fixtureSnapshot: Snapshot = snapshotSchema.parse({
  manifest: { fetchedAt: "2026-12-01T00:00:00.000Z", baseUrl: base },
  categories: [
    cat(10, "Africa", "africa"),
    cat(11, "Afro Pride", "afro-pride", 10),
    cat(20, "Animal", "animal"),
    cat(21, "Lion", "lion", 20),
    cat(22, "Empty Sub", "empty-sub", 20),
    cat(30, "Hoodies", "hoodies"),
    cat(40, "City", "city"),
    cat(50, "Quote", "quote"),
    cat(60, "Uncategorized", "uncategorized"),
  ],
  tags: [
    { id: 1, name: "Pride", slug: "pride", count: 1 },
    { id: 2, name: "Lion", slug: "lion", count: 2 },
  ],
  products: [
    product(101, "DTG / DTF Print On Demand T-Shirt Afro Pride", "afro-pride-t-shirt", [10, 11], {
      tags: [{ id: 1, name: "Pride", slug: "pride" }],
      variations: [1001, 1002, 1003, 1004],
    }),
    // Hoodie-front product with a theme slug and a title that can't be parsed (fixed via mapping).
    product(102, "Africa", "africa", [10, 30], {
      permalink: `${base}/africa/`,
      price: "69.90",
      regular_price: "69.90",
    }),
    product(103, "DTG / DTF Print On Demand Hoodie Back Lion Heart", "lion-heart-hoodie-back", [20, 21], {
      tags: [{ id: 2, name: "Lion", slug: "lion" }],
    }),
    product(104, "DTG / DTF Print On Demand T-Shirt Lion Heart", "lion-heart-t-shirt", [20, 21], {
      tags: [{ id: 2, name: "Lion", slug: "lion" }],
    }),
    product(105, "DTG / DTF Print On Demand T-Shirt lion heart", "lion-heart-t-shirt-2", [20, 21]),
    product(106, "DTG / DTF Print On Demand T-Shirt Batman Night", "batman-night-t-shirt", [40]),
    product(107, "Full Color Custom Hoodie Printing Rock &#038; Roll", "rock-roll-hoodie", [50]),
    product(108, "Gift Card", "gift-card", [60], { type: "simple", price: "50", regular_price: "50" }),
    product(109, "DTG / DTF Print On Demand T-Shirt Secret Draft", "secret-draft", [40], { status: "draft" }),
    product(110, "DTG / DTF Print On Demand Cap Zürich Skyline", "zurich-skyline-cap", [40, 50], {
      price: "35.00",
      regular_price: "35.00",
    }),
  ],
  variations: {
    "101": [
      {
        id: 1001,
        attributes: [
          { id: 1, name: "Color", option: "Black" },
          { id: 2, name: "Size", option: "M" },
        ],
        image: img("afro-black", "Afro Pride T-Shirt black"),
      },
      {
        id: 1002,
        attributes: [
          { id: 1, name: "Color", option: "White" },
          { id: 2, name: "Size", option: "L" },
        ],
        image: img("afro-white"),
      },
      {
        id: 1003,
        attributes: [
          { id: 1, name: "Farbe", option: "Schwarz" },
          { id: 2, name: "Size", option: "S" },
        ],
        // Same image as 1001: must not be imported twice.
        image: img("afro-black"),
      },
      {
        id: 1004,
        attributes: [
          { id: 1, name: "Color", option: "Pink" },
          { id: 2, name: "Size", option: "XXL" },
        ],
        image: null,
      },
    ],
  },
  pages: [
    { id: 1, slug: "home", link: `${base}/`, status: "publish", title: { rendered: "Home" } },
    { id: 2, slug: "about-us", link: `${base}/about-us/`, status: "publish", title: { rendered: "About" } },
    { id: 3, slug: "contact", link: `${base}/contact/`, status: "publish", title: { rendered: "Contact" } },
    { id: 4, slug: "cart", link: `${base}/cart/`, status: "publish", title: { rendered: "Cart" } },
    {
      id: 5,
      slug: "checkout",
      link: `${base}/checkout/`,
      status: "publish",
      title: { rendered: "Checkout" },
    },
    {
      id: 6,
      slug: "summer-sale",
      link: `${base}/summer-sale/`,
      status: "publish",
      title: { rendered: "Sale" },
    },
    { id: 7, slug: "old-draft", link: `${base}/old-draft/`, status: "draft", title: { rendered: "Draft" } },
  ],
});

export const fixtureRefs = {
  garments: [
    {
      code: "TSHIRT",
      slug: "t-shirt",
      name: "T-Shirt",
      descriptionTemplate: "{{design}} on a soft T-shirt.",
    },
    { code: "HOODIEF", slug: "hoodie-front", name: "Hoodie (front print)", descriptionTemplate: null },
    { code: "HOODIEB", slug: "hoodie-back", name: "Hoodie (back print)", descriptionTemplate: null },
    { code: "SWEAT", slug: "sweatshirt", name: "Sweatshirt", descriptionTemplate: null },
    { code: "SLEEVELESS", slug: "sleeveless", name: "Sleeveless", descriptionTemplate: null },
    { code: "CAP", slug: "cap", name: "Cap", descriptionTemplate: null },
  ],
  colours: ["BLACK", "BLUE", "GREEN", "RED", "WHITE", "YELLOW"].map((code) => ({ code, name: code })),
  sizes: ["S", "M", "L", "XL"],
} as const;
