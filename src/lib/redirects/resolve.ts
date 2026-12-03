/**
 * Redirect rules shared by the admin (saving, checking) and the request proxy (serving).
 * Pure functions: no database, so the proxy can run them against its in-memory table.
 */
import { normalisePath } from "@/lib/paths";

export const MAX_REDIRECT_HOPS = 5;

export interface RedirectRule {
  toPath: string;
  statusCode: number;
}

type Lookup = (
  fromPath: string,
) => RedirectRule | null | undefined | Promise<RedirectRule | null | undefined>;

/**
 * Where a path finally leads, following chains (A → B → C) up to MAX_REDIRECT_HOPS,
 * so visitors get one hop even when redirects were added at different times.
 * The status code is the first rule's (a permanent move stays permanent). A loop gives null.
 */
export async function resolveChain(lookup: Lookup, path: string): Promise<RedirectRule | null> {
  let current = normalisePath(path);
  let first: RedirectRule | null = null;
  const seen = new Set([current]);
  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop++) {
    const r = await lookup(current);
    if (!r) break;
    first ??= r;
    if (/^https:\/\//.test(r.toPath)) return { toPath: r.toPath, statusCode: first.statusCode };
    if (seen.has(r.toPath)) return null; // a loop: serve the page (or its 404) instead
    seen.add(r.toPath);
    current = r.toPath;
  }
  return first ? { toPath: current, statusCode: first.statusCode } : null;
}

/**
 * A redirect that ends on a product page nobody can see (a design hidden for licensing,
 * or switched off) goes to the fallback instead, with a temporary 302: if the design is
 * shown again, the original redirect works again and search engines haven't dropped it.
 * `unavailable` maps hidden product paths to their fallback (the garment's shop page).
 */
export function avoidHiddenTarget(
  rule: RedirectRule | null,
  unavailable: ReadonlyMap<string, string>,
): RedirectRule | null {
  const fallback = rule && unavailable.get(rule.toPath);
  return fallback ? { toPath: fallback, statusCode: 302 } : rule;
}

/**
 * Paths the new shop serves itself. The proxy lets these through without a lookup;
 * everything else is checked against the redirect table.
 */
const APP_ROUTES = [
  "/shop",
  "/p",
  "/themes",
  "/studio",
  "/cart",
  "/order",
  "/about",
  "/contact",
  "/faq",
  "/shipping-returns",
  "/impressum",
  "/privacy",
  "/terms",
  "/styleguide",
  "/admin",
  "/api",
  "/_next",
];
const APP_FILES = new Set(["/", "/robots.txt", "/sitemap.xml", "/favicon.ico", "/icon.svg"]);

export function isAppRoute(path: string): boolean {
  if (APP_FILES.has(path)) return true;
  return APP_ROUTES.some((r) => path === r || path.startsWith(`${r}/`));
}

/**
 * Requests not worth recording as "not found": vulnerability scanners and old WordPress
 * internals (nobody links to these, and bots try thousands of them).
 */
const NOISE = [
  /^\/wp-/,
  /\.(php|asp|aspx|jsp|cgi|env|ini|sql|bak|zip|tar|gz|log|yml|yaml|xml|txt)$/,
  /^\/\./, // dotfiles: /.env, /.git/config
  /\/\.\.?(\/|$)/,
  /^\/(cgi-bin|vendor|phpmyadmin|xmlrpc|feed|wp|wordpress|admin\.php|autodiscover)(\/|$)/,
  /^\/(apple-touch-icon|browserconfig|ads\.txt|security\.txt)/,
];
export const MAX_MISS_PATH = 300;

export function isNoise(path: string): boolean {
  return path.length > MAX_MISS_PATH || NOISE.some((re) => re.test(path));
}

/** Query parameters kept on a redirect: campaign tags, so old ads and newsletters still count. */
export function carriedQuery(search: URLSearchParams): string {
  const kept = new URLSearchParams();
  for (const [k, v] of search) if (/^utm_[a-z]+$/.test(k)) kept.append(k, v);
  const s = kept.toString();
  return s ? `?${s}` : "";
}
