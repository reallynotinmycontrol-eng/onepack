import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

const garmentCode = z.enum(["TSHIRT", "HOODIEF", "HOODIEB", "SWEAT", "SLEEVELESS", "CAP"]);

/**
 * Hand-maintained corrections for the migration (scripts/migrate-woo/mapping.json).
 * Everything the automatic rules get wrong is fixed here, never in code, so the
 * migration stays repeatable.
 */
export const mappingSchema = z.object({
  /** Permalink bases for category archives. Add "" if categories are also reachable at /<slug>/. */
  categoryBases: z.array(z.string()).default(["product-category"]),
  tagBase: z.string().default("product-tag"),

  /** Per-product fixes, keyed by Woo product id or "slug:<product-slug>". */
  products: z
    .record(
      z.string(),
      z.object({
        garment: garmentCode.optional(),
        design: z.string().optional(),
        /** Leave the product out; give a redirect target so its URL is still mapped. */
        skip: z.boolean().optional(),
        redirectTo: z.string().optional(),
      }),
    )
    .default({}),

  /** Woo category slug → theme slug, or null if the category is not a theme. Overrides the defaults. */
  categoryThemes: z.record(z.string(), z.string().nullable()).default({}),
  /** Theme slug → theme slug, to merge variants ("cap-animals" style plurals are merged automatically). */
  themeAliases: z.record(z.string(), z.string()).default({}),
  /** Woo category slug → garment, for garment categories ("t-shirts", "hoodies", ...). */
  garmentCategories: z.record(z.string(), garmentCode).default({}),

  /** WP page slug → new path. Merged over the built-in defaults. */
  pages: z.record(z.string(), z.string()).default({}),
  /** Extra or overriding redirects: old path → new path. Applied last. */
  paths: z.record(z.string(), z.string()).default({}),

  licensing: z
    .object({
      /** Extra words that mark a design as a licensed brand. */
      extraKeywords: z.array(z.string()).default([]),
      /** Design slugs that ARE licensed (OnePac confirmed) and may be shown. */
      allow: z.array(z.string()).default([]),
    })
    .default({ extraKeywords: [], allow: [] }),

  /** Woo attribute values → colour code / size code, e.g. "Schwarz": "BLACK", "XXL": null. */
  colourAliases: z.record(z.string(), z.string().nullable()).default({}),
  sizeAliases: z.record(z.string(), z.string().nullable()).default({}),
});

export type Mapping = z.infer<typeof mappingSchema>;

export const DEFAULT_MAPPING_PATH = path.resolve(import.meta.dirname, "mapping.json");

export function loadMapping(file = DEFAULT_MAPPING_PATH): Mapping {
  return mappingSchema.parse(JSON.parse(readFileSync(file, "utf8")));
}
