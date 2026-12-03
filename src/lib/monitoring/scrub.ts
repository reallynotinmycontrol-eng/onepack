/**
 * Strips personal data from error reports before they leave the server or browser
 * (privacy policy: "We remove personal data from these reports where we can").
 * Customer names, addresses and emails live in orders; error reports only need the
 * technical part. Works on Sentry's event shape without importing its types.
 */

// Also URL-encoded ("anna%40example.ch"), as in request paths.
const EMAIL = /[A-Z0-9._%+-]+(?:@|%40)[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// Phone numbers as people write them: international (+41 …) or Swiss national (044 …).
// Order numbers (OP-2026-00123), prices and ids don't start that way and stay readable.
const PHONE = /(?<![\w.-])(?:\+|0)\d[\d ()./-]{7,}\d(?![\w.])/g;
const SECRET_PARAMS = /([?&](?:token|t|key|session_id|code)=)[^&#\s]+/gi;
const SENSITIVE_HEADERS = new Set([
  "cookie",
  "authorization",
  "x-forwarded-for",
  "cf-connecting-ip",
  "x-real-ip",
  "stripe-signature",
]);

export function scrubText(text: string): string {
  return text.replace(EMAIL, "[email]").replace(PHONE, "[phone]").replace(SECRET_PARAMS, "$1[redacted]");
}

interface Scrubbable {
  message?: string;
  user?: unknown;
  request?: {
    url?: string;
    query_string?: unknown;
    cookies?: unknown;
    data?: unknown;
    headers?: Record<string, string>;
  };
  exception?: { values?: { value?: string }[] };
  breadcrumbs?: { message?: string; data?: Record<string, unknown> }[];
  extra?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
  tags?: Record<string, unknown>;
}

/** Scrub every string inside a value (console breadcrumbs nest the logged objects). */
function scrubDeep<T>(value: T, depth = 0): T {
  if (typeof value === "string") return scrubText(value) as T;
  if (depth > 8 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => scrubDeep(v, depth + 1)) as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) out[k] = scrubDeep(v, depth + 1);
  return out as T;
}

export function scrubEvent<E extends Scrubbable>(event: E): E {
  if (event.message) event.message = scrubText(event.message);
  // No user identity at all: customers are guests, and staff IDs aren't needed to fix bugs.
  delete event.user;
  const req = event.request;
  if (req) {
    delete req.cookies;
    delete req.data; // form posts hold names, addresses and emails
    delete req.query_string;
    if (req.url) req.url = scrubText(req.url);
    if (req.headers) {
      for (const name of Object.keys(req.headers)) {
        if (SENSITIVE_HEADERS.has(name.toLowerCase())) delete req.headers[name];
      }
    }
  }
  for (const ex of event.exception?.values ?? []) {
    if (ex.value) ex.value = scrubText(ex.value);
  }
  if (event.breadcrumbs) event.breadcrumbs = scrubDeep(event.breadcrumbs);
  if (event.extra) event.extra = scrubDeep(event.extra);
  if (event.contexts) event.contexts = scrubDeep(event.contexts);
  if (event.tags) event.tags = scrubDeep(event.tags);
  return event;
}

export function scrubBreadcrumb<B extends { message?: string; data?: Record<string, unknown> }>(b: B): B {
  return scrubEvent({ breadcrumbs: [b] }).breadcrumbs![0] as B;
}

/** "staging" or "production" for the browser, which runs the same build in both. */
export function environmentForHost(hostname: string): string {
  if (hostname === "onepac.shop" || hostname === "www.onepac.shop") return "production";
  if (hostname.startsWith("staging.")) return "staging";
  return "development";
}
