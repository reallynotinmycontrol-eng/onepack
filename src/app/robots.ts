import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo";

/**
 * Production's robots.txt (the image is built with the production URL). Staging is kept out
 * of search engines separately: Caddy sends `X-Robots-Tag: noindex` and asks for a password.
 */
export default function robots(): MetadataRoute.Robots {
  const site = siteUrl();
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/cart", "/order/"] }],
    sitemap: `${site}/sitemap.xml`,
  };
}
