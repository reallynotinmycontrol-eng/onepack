/**
 * Runs before every page request (Node.js runtime):
 *  - old shop addresses (WooCommerce products, categories, pages) and staff redirects
 *    go to their new page in one hop, carrying campaign (utm_) tags;
 *  - addresses that don't exist are counted for the admin's "Not found" list;
 *  - trailing slashes are removed here (one redirect instead of slash-then-redirect).
 * The shop's own routes pass straight through without any lookup.
 */
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import pg from "pg";
import { normalisePath } from "@/lib/paths";
import { carriedQuery, isAppRoute, isNoise } from "@/lib/redirects/resolve";
import { createRedirectStore, type RedirectStore } from "@/lib/redirects/store";

let store: RedirectStore | null = null;
function getStore(): RedirectStore | null {
  if (!process.env.DATABASE_URL) return null;
  if (!store) {
    // Two connections at most: the proxy only reads the table once a minute and writes counters.
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
    pool.on("error", (err) => console.error("[redirects] database:", err.message));
    // REDIRECTS_TTL_MS: how long the in-memory table is used (tests shorten it; default one minute).
    const ttl = Number(process.env.REDIRECTS_TTL_MS);
    store = createRedirectStore({
      query: (sql, params) => pool.query(sql, params),
      ttlMs: Number.isFinite(ttl) && ttl >= 0 ? ttl : undefined,
      flushMs: Number.isFinite(ttl) && ttl >= 0 ? Math.min(ttl, 10_000) : undefined,
    });
  }
  return store;
}

/** Old WordPress/Yoast sitemaps (search consoles keep asking for them). */
const OLD_SITEMAP = /^\/[\w-]*sitemap[\w-]*\.xml$/i;

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  const url = request.nextUrl;
  const path = url.pathname;
  const trimmed = path.length > 1 ? path.replace(/\/+$/, "") || "/" : path;
  // A plain URL: NextURL would put the slash back when serialising.
  const withoutSlash = () => NextResponse.redirect(new URL(trimmed + url.search, request.url), 308);

  if (isAppRoute(trimmed)) return trimmed === path ? NextResponse.next() : withoutSlash();
  if (request.method !== "GET" && request.method !== "HEAD") return NextResponse.next();
  if (OLD_SITEMAP.test(trimmed)) return NextResponse.redirect(new URL("/sitemap.xml", url), 301);

  const redirects = getStore();
  if (redirects) {
    const rule = await redirects.resolve(path).catch(() => null);
    if (rule) {
      redirects.recordHit(path);
      const flush = redirects.flushIfDue();
      if (flush) event.waitUntil(flush);
      const target = /^https:\/\//.test(rule.toPath)
        ? new URL(rule.toPath)
        : new URL(rule.toPath + carriedQuery(url.searchParams), url);
      return NextResponse.redirect(target, rule.statusCode === 302 ? 302 : 301);
    }
    // A slashed miss is counted on the follow-up request without the slash.
    if (trimmed === path && !isNoise(normalisePath(path))) {
      redirects.recordMiss(path);
      const flush = redirects.flushIfDue();
      if (flush) event.waitUntil(flush);
    }
  }
  return trimmed === path ? NextResponse.next() : withoutSlash();
}

export const config = {
  // Everything except build assets (hashed files never need redirects).
  matcher: ["/((?!_next/static|_next/image).*)"],
};
