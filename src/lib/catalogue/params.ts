import { z } from "zod";

/** Shop listing query string (?sort=&page=&theme=), validated like any server input. */
export const SORTS = ["newest", "name", "price-asc", "price-desc"] as const;
export type Sort = (typeof SORTS)[number];
export const PAGE_SIZE = 24;

const first = (v: unknown) => (Array.isArray(v) ? v[0] : v);

const schema = z.object({
  sort: z.preprocess(first, z.enum(SORTS).catch("newest")).default("newest"),
  page: z.preprocess(first, z.coerce.number().int().min(1).max(1000).catch(1)).default(1),
  theme: z.preprocess(
    first,
    z
      .string()
      .regex(/^[a-z0-9-]{1,80}$/)
      .optional()
      .catch(undefined),
  ),
});

export type ListingQuery = z.infer<typeof schema>;

/** Never throws: bad values fall back to defaults, so hand-edited URLs still work. */
export function parseListingQuery(searchParams: Record<string, string | string[] | undefined>): ListingQuery {
  return schema.parse(searchParams);
}

export function paginate<T>(items: readonly T[], page: number, size = PAGE_SIZE) {
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(page, pageCount);
  return {
    items: items.slice((current - 1) * size, current * size),
    page: current,
    pageCount,
    total: items.length,
  };
}
