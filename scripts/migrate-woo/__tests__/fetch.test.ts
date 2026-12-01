import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fetchSnapshot, loadSnapshot, saveSnapshot, WooClient } from "../fetch";
import { wooProduct, wooTag, wpPage } from "../woo-schema";
import { fixtureSnapshot } from "./fixtures/snapshot";

/** A fake WooCommerce server backed by the fixture snapshot. */
function fakeWoo(opts: { failFirst?: number } = {}) {
  const calls: { path: string; page: number; auth: string | null }[] = [];
  let failures = opts.failFirst ?? 0;
  const data: Record<string, unknown[]> = {
    "/wp-json/wc/v3/products": fixtureSnapshot.products,
    "/wp-json/wc/v3/products/categories": fixtureSnapshot.categories,
    "/wp-json/wc/v3/products/tags": fixtureSnapshot.tags,
    "/wp-json/wp/v2/pages": fixtureSnapshot.pages,
    "/wp-json/wc/v3/orders": [],
  };
  for (const [id, v] of Object.entries(fixtureSnapshot.variations))
    data[`/wp-json/wc/v3/products/${id}/variations`] = v;

  const fetchImpl = (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    const page = Number(url.searchParams.get("page"));
    const perPage = Number(url.searchParams.get("per_page"));
    calls.push({ path: url.pathname, page, auth: new Headers(init?.headers).get("authorization") });
    if (failures > 0) {
      failures--;
      return new Response("busy", { status: 503 });
    }
    const all = data[url.pathname] ?? [];
    const totalPages = Math.max(1, Math.ceil(all.length / perPage));
    return new Response(JSON.stringify(all.slice((page - 1) * perPage, page * perPage)), {
      headers: { "content-type": "application/json", "x-wp-totalpages": String(totalPages) },
    });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

const creds = {
  baseUrl: "https://onepac.shop",
  consumerKey: "ck_test",
  consumerSecret: "cs_test",
  retryDelayMs: 1,
};

describe("WooClient", () => {
  it("follows pagination", async () => {
    const { fetchImpl, calls } = fakeWoo();
    const client = new WooClient({ ...creds, perPage: 3, fetchImpl });
    const products = await client.getAll("wc/v3/products", wooProduct);
    expect(products).toHaveLength(10);
    expect(calls.map((c) => c.page)).toEqual([1, 2, 3, 4]);
  });

  it("authenticates WooCommerce calls only, never in the URL", async () => {
    const { fetchImpl, calls } = fakeWoo();
    const client = new WooClient({ ...creds, fetchImpl });
    await client.getAll("wc/v3/products/tags", wooTag);
    await client.getAll("wp/v2/pages", wpPage);
    expect(calls[0].auth).toBe(`Basic ${Buffer.from("ck_test:cs_test").toString("base64")}`);
    expect(calls[1].auth).toBeNull();
  });

  it("retries 5xx responses with backoff", async () => {
    const { fetchImpl, calls } = fakeWoo({ failFirst: 2 });
    const client = new WooClient({ ...creds, fetchImpl });
    expect(await client.getAll("wc/v3/products/tags", wooTag)).toHaveLength(2);
    expect(calls).toHaveLength(3);
  });

  it("gives up after 4 attempts without leaking credentials", async () => {
    const { fetchImpl } = fakeWoo({ failFirst: 10 });
    const client = new WooClient({ ...creds, fetchImpl });
    const err = await client.getAll("wc/v3/products/tags", wooTag).catch((e: Error) => e);
    expect(String(err)).toContain("503");
    expect(String(err)).not.toContain("cs_test");
  });
});

describe("fetchSnapshot / saveSnapshot / loadSnapshot", () => {
  it("downloads everything and round-trips through disk", async () => {
    const { fetchImpl } = fakeWoo();
    const snapshot = await fetchSnapshot({ ...creds, fetchImpl });
    expect(snapshot.products).toHaveLength(10);
    expect(snapshot.variations["101"]).toHaveLength(4);
    expect(snapshot.pages).toHaveLength(7);

    const dir = await mkdtemp(path.join(tmpdir(), "woo-"));
    try {
      await saveSnapshot(snapshot, dir);
      expect(await loadSnapshot(dir)).toEqual(snapshot);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
