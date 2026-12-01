/**
 * Step 1: download a raw JSON snapshot of the WooCommerce shop (read-only key).
 * Everything later works from this snapshot, offline.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import pLimit from "p-limit";
import { z } from "zod";
import {
  snapshotSchema,
  wooCategory,
  wooOrder,
  wooProduct,
  wooTag,
  wooVariation,
  wpPage,
  type Snapshot,
} from "./woo-schema";

export interface FetchOptions {
  baseUrl: string;
  consumerKey: string;
  consumerSecret: string;
  includeOrders?: boolean;
  perPage?: number;
  concurrency?: number;
  fetchImpl?: typeof fetch;
  log?: (msg: string) => void;
  /** Delay between retries in ms (overridden in tests). */
  retryDelayMs?: number;
}

export class WooClient {
  private readonly fetchImpl: typeof fetch;
  private readonly authHeader: string;
  private readonly perPage: number;
  private readonly retryDelayMs: number;
  private readonly log: (msg: string) => void;

  constructor(private readonly opts: FetchOptions) {
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.authHeader = `Basic ${Buffer.from(`${opts.consumerKey}:${opts.consumerSecret}`).toString("base64")}`;
    this.perPage = opts.perPage ?? 100;
    this.retryDelayMs = opts.retryDelayMs ?? 1000;
    this.log = opts.log ?? (() => {});
  }

  /** GET every page of a list endpoint. `wc/v3` calls are authenticated; `wp/v2` ones are public. */
  async getAll<T>(endpoint: string, schema: z.ZodType<T>, params: Record<string, string> = {}): Promise<T[]> {
    const items: T[] = [];
    for (let page = 1; ; page++) {
      const url = new URL(`/wp-json/${endpoint}`, this.opts.baseUrl);
      for (const [k, v] of Object.entries({
        ...params,
        per_page: String(this.perPage),
        page: String(page),
      })) {
        url.searchParams.set(k, v);
      }
      const res = await this.request(url, endpoint.startsWith("wc/"));
      const body: unknown = await res.json();
      const batch = z.array(schema).parse(body);
      items.push(...batch);
      const totalPages = Number(res.headers.get("x-wp-totalpages") ?? "1");
      if (batch.length === 0 || page >= totalPages) break;
    }
    return items;
  }

  private async request(url: URL, authenticated: boolean, attempt = 1): Promise<Response> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (authenticated) headers.Authorization = this.authHeader;
    let res: Response | undefined;
    try {
      res = await this.fetchImpl(url, { headers });
    } catch (err) {
      if (attempt >= 4) throw new Error(`Network error for ${url.pathname}: ${(err as Error).message}`);
    }
    if (res?.ok) return res;
    const retryable = !res || res.status === 429 || res.status >= 500;
    if (retryable && attempt < 4) {
      const delay = this.retryDelayMs * 2 ** (attempt - 1);
      this.log(`  retry ${attempt}/3 for ${url.pathname} (${res?.status ?? "network error"}) in ${delay} ms`);
      await new Promise((r) => setTimeout(r, delay));
      return this.request(url, authenticated, attempt + 1);
    }
    // Only the path is printed: credentials are in a header, never in the URL.
    throw new Error(`WooCommerce request failed: ${res?.status} ${res?.statusText} for ${url.pathname}`);
  }
}

export async function fetchSnapshot(opts: FetchOptions): Promise<Snapshot> {
  const log = opts.log ?? (() => {});
  const client = new WooClient(opts);

  log("Fetching categories, tags and pages…");
  const [categories, tags, pages] = await Promise.all([
    client.getAll("wc/v3/products/categories", wooCategory),
    client.getAll("wc/v3/products/tags", wooTag),
    client.getAll("wp/v2/pages", wpPage),
  ]);

  log("Fetching products…");
  const products = await client.getAll("wc/v3/products", wooProduct, { status: "any" });
  log(`  ${products.length} products`);

  log("Fetching variations…");
  const limit = pLimit(opts.concurrency ?? 4);
  const variable = products.filter((p) => p.variations.length > 0);
  let done = 0;
  const variationEntries = await Promise.all(
    variable.map((p) =>
      limit(async () => {
        const v = await client.getAll(`wc/v3/products/${p.id}/variations`, wooVariation);
        if (++done % 100 === 0) log(`  ${done}/${variable.length} products`);
        return [String(p.id), v] as const;
      }),
    ),
  );

  let orders: Snapshot["orders"] = [];
  if (opts.includeOrders ?? true) {
    log("Fetching orders (for the CSV archive)…");
    orders = await client.getAll("wc/v3/orders", wooOrder, { status: "any" });
  }

  return snapshotSchema.parse({
    manifest: { fetchedAt: new Date().toISOString(), baseUrl: opts.baseUrl },
    products,
    variations: Object.fromEntries(variationEntries),
    categories,
    tags,
    pages,
    orders,
  });
}

const FILES = ["manifest", "products", "variations", "categories", "tags", "pages", "orders"] as const;

export async function saveSnapshot(snapshot: Snapshot, dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  for (const name of FILES) {
    await writeFile(path.join(dir, `${name}.json`), JSON.stringify(snapshot[name], null, 2));
  }
}

export async function loadSnapshot(dir: string): Promise<Snapshot> {
  const parts = Object.fromEntries(
    await Promise.all(
      FILES.map(async (name) => {
        try {
          return [name, JSON.parse(await readFile(path.join(dir, `${name}.json`), "utf8"))] as const;
        } catch (err) {
          if (name === "orders") return [name, []] as const;
          throw new Error(`Cannot read ${name}.json in ${dir}: ${(err as Error).message}`);
        }
      }),
    ),
  );
  return snapshotSchema.parse(parts);
}
