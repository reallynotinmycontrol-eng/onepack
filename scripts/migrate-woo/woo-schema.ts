import { z } from "zod";

/**
 * The subset of the WooCommerce REST v3 / WP v2 responses the migration uses.
 * Snapshots are validated with these schemas before transforming, so a change in
 * the shop's data fails loudly instead of producing a half-empty import.
 */

const ref = z.object({ id: z.number(), name: z.string(), slug: z.string() });

export const wooImage = z.object({
  id: z.number().optional(),
  src: z.url(),
  alt: z
    .string()
    .nullish()
    .transform((v) => v ?? ""),
});

export const wooProduct = z.object({
  id: z.number(),
  name: z.string(),
  slug: z.string(),
  permalink: z.url(),
  type: z.string(),
  status: z.string(),
  description: z.string().default(""),
  short_description: z.string().default(""),
  price: z.string().default(""),
  regular_price: z.string().default(""),
  categories: z.array(ref).default([]),
  tags: z.array(ref).default([]),
  images: z.array(wooImage).default([]),
  attributes: z
    .array(z.object({ id: z.number(), name: z.string(), options: z.array(z.string()).default([]) }))
    .default([]),
  variations: z.array(z.number()).default([]),
});

export const wooVariation = z.object({
  id: z.number(),
  status: z.string().default("publish"),
  price: z.string().default(""),
  regular_price: z.string().default(""),
  sku: z.string().default(""),
  image: wooImage.nullish(),
  attributes: z.array(z.object({ id: z.number(), name: z.string(), option: z.string() })).default([]),
});

export const wooCategory = z.object({
  id: z.number(),
  name: z.string(),
  slug: z.string(),
  parent: z.number().default(0),
  count: z.number().default(0),
});

export const wooTag = ref.extend({ count: z.number().default(0) });

export const wpPage = z.object({
  id: z.number(),
  slug: z.string(),
  link: z.url(),
  status: z.string().default("publish"),
  title: z.object({ rendered: z.string() }),
});

export const wooOrder = z.object({
  id: z.number(),
  number: z.string(),
  status: z.string(),
  date_created: z.string(),
  currency: z.string(),
  total: z.string(),
  billing: z
    .object({
      first_name: z.string().default(""),
      last_name: z.string().default(""),
      email: z.string().default(""),
      city: z.string().default(""),
      country: z.string().default(""),
    })
    .partial()
    .default({}),
  line_items: z
    .array(z.object({ name: z.string(), quantity: z.number(), total: z.string(), sku: z.string().nullish() }))
    .default([]),
});

export type WooProduct = z.infer<typeof wooProduct>;
export type WooVariation = z.infer<typeof wooVariation>;
export type WooCategory = z.infer<typeof wooCategory>;
export type WooTag = z.infer<typeof wooTag>;
export type WpPage = z.infer<typeof wpPage>;
export type WooOrder = z.infer<typeof wooOrder>;

export const snapshotSchema = z.object({
  manifest: z.object({ fetchedAt: z.string(), baseUrl: z.url() }),
  products: z.array(wooProduct),
  /** Keyed by product id. */
  variations: z.record(z.string(), z.array(wooVariation)),
  categories: z.array(wooCategory),
  tags: z.array(wooTag),
  pages: z.array(wpPage),
  orders: z.array(wooOrder).default([]),
});

export type Snapshot = z.infer<typeof snapshotSchema>;
