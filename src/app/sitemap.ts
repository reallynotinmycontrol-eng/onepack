import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getGarments, getSitemapListings, getThemes } from "@/lib/catalogue";
import { absoluteUrl } from "@/lib/seo";

/** Information pages, always listed. */
const PAGES = ["/", "/shop", "/themes", "/studio", "/about", "/contact", "/faq", "/shipping-returns"];
const LEGAL = ["/impressum", "/privacy", "/terms"];

/**
 * Every page search engines should know: the shop's pages, garments, themes and each product
 * page (about 2,300, well under the 50,000 per-file limit). Built per request from the cached
 * catalogue, so hidden designs drop out as soon as staff hide them.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection(); // the catalogue is in the database, which the build doesn't have
  const [listings, garments, themes] = await Promise.all([getSitemapListings(), getGarments(), getThemes()]);
  return [
    ...PAGES.map((p) => ({
      url: absoluteUrl(p),
      changeFrequency: "weekly" as const,
      priority: p === "/" ? 1 : 0.6,
    })),
    ...garments.map((g) => ({
      url: absoluteUrl(`/shop/${g.slug}`),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    ...themes.map((th) => ({
      url: absoluteUrl(`/themes/${th.slug}`),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    ...listings.map((l) => ({
      url: absoluteUrl(l.href),
      lastModified: l.lastModified,
      changeFrequency: "monthly" as const,
      priority: 0.8,
      ...(l.image ? { images: [absoluteUrl(l.image)] } : {}),
    })),
    ...LEGAL.map((p) => ({ url: absoluteUrl(p), changeFrequency: "yearly" as const, priority: 0.2 })),
  ];
}
