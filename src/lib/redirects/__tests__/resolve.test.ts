import { describe, expect, it } from "vitest";
import {
  avoidHiddenTarget,
  carriedQuery,
  isAppRoute,
  isNoise,
  resolveChain,
  type RedirectRule,
} from "../resolve";
import { createRedirectStore, type Query } from "../store";

const table = (rules: Record<string, RedirectRule>) => (p: string) => rules[p];

describe("redirect chains", () => {
  it("follows chains in one hop, keeps the first status and refuses loops", async () => {
    const rules = table({
      "/product/old-tee": { toPath: "/product/new-tee", statusCode: 301 },
      "/product/new-tee": { toPath: "/p/t-shirt/lion", statusCode: 302 },
      "/a": { toPath: "/b", statusCode: 301 },
      "/b": { toPath: "/a", statusCode: 301 },
      "/out": { toPath: "https://example.com/x", statusCode: 302 },
    });
    expect(await resolveChain(rules, "https://onepac.shop/Product/Old-Tee/?x=1")).toEqual({
      toPath: "/p/t-shirt/lion",
      statusCode: 301,
    });
    expect(await resolveChain(rules, "/a")).toBeNull();
    expect(await resolveChain(rules, "/out")).toEqual({ toPath: "https://example.com/x", statusCode: 302 });
    expect(await resolveChain(rules, "/nothing")).toBeNull();
  });

  it("stops after five hops", async () => {
    const rules: Record<string, RedirectRule> = {};
    for (let i = 0; i < 8; i++) rules[`/r${i}`] = { toPath: `/r${i + 1}`, statusCode: 301 };
    expect(await resolveChain(table(rules), "/r0")).toEqual({ toPath: "/r5", statusCode: 301 });
  });
});

describe("redirects to hidden products", () => {
  const hidden = new Map([["/p/cap/batman", "/shop/cap"]]);
  it("replaces a hidden target with its fallback, as a 302", () => {
    expect(avoidHiddenTarget({ toPath: "/p/cap/batman", statusCode: 301 }, hidden)).toEqual({
      toPath: "/shop/cap",
      statusCode: 302,
    });
  });
  it("leaves other targets and no-match alone", () => {
    const rule = { toPath: "/p/cap/lion", statusCode: 301 };
    expect(avoidHiddenTarget(rule, hidden)).toBe(rule);
    expect(avoidHiddenTarget(null, hidden)).toBeNull();
  });
});

describe("what the proxy looks at", () => {
  it("lets the shop's own routes through", () => {
    for (const p of [
      "/",
      "/shop",
      "/shop/cap",
      "/p/t-shirt/lion",
      "/admin/designs",
      "/api/x",
      "/sitemap.xml",
    ]) {
      expect(isAppRoute(p), p).toBe(true);
    }
    for (const p of ["/product/lion", "/product-category/animal", "/shopping", "/about-us", "/africa"]) {
      expect(isAppRoute(p), p).toBe(false);
    }
  });

  it("doesn't record scanner noise as missing pages", () => {
    for (const p of [
      "/wp-login.php",
      "/wp-content/uploads/a.jpg",
      "/.env",
      "/.git/config",
      "/xmlrpc",
      "/a/../b",
    ]) {
      expect(isNoise(p), p).toBe(true);
    }
    expect(isNoise(`/${"x".repeat(400)}`)).toBe(true);
    expect(isNoise("/product/old-lion-shirt")).toBe(false);
  });

  it("carries campaign tags only", () => {
    expect(carriedQuery(new URLSearchParams("utm_source=news&add-to-cart=12&utm_campaign=x"))).toBe(
      "?utm_source=news&utm_campaign=x",
    );
    expect(carriedQuery(new URLSearchParams("attribute_pa_color=red"))).toBe("");
  });
});

describe("the proxy's redirect store", () => {
  function fakeDb() {
    const calls: { sql: string; params?: unknown[] }[] = [];
    let loads = 0;
    const query: Query = async (sql, params) => {
      calls.push({ sql, params });
      if (sql.startsWith(`SELECT "fromPath"`)) {
        loads++;
        return {
          rows: [
            { fromPath: "/product/lion", toPath: "/p/t-shirt/lion-heart", statusCode: 301 },
            { fromPath: "/product/batman-cap", toPath: "/p/cap/batman", statusCode: 301 },
          ],
        };
      }
      if (sql.startsWith(`SELECT '/p/'`)) return { rows: [{ path: "/p/cap/batman", fallback: "/shop/cap" }] };
      if (sql.includes("count(*)")) return { rows: [{ n: 0 }] };
      return { rows: [] };
    };
    return { calls, query, loads: () => loads };
  }

  it("loads the table once per minute and batches counters", async () => {
    let clock = 1_000_000;
    const db = fakeDb();
    const store = createRedirectStore({ query: db.query, now: () => clock, flushMs: 10_000 });
    expect(await store.resolve("/Product/Lion/")).toEqual({
      toPath: "/p/t-shirt/lion-heart",
      statusCode: 301,
    });
    expect(await store.resolve("/nope")).toBeNull();
    expect(db.loads()).toBe(1);

    store.recordHit("/product/lion/");
    store.recordHit("/product/lion");
    store.recordMiss("/Gone");
    expect(store.flushIfDue()).toBeNull(); // too soon after start
    clock += 10_001;
    await store.flushIfDue();
    const hit = db.calls.find((c) => c.sql.includes(`UPDATE "Redirect"`))!;
    expect(hit.params?.slice(0, 2)).toEqual([["/product/lion"], [2]]);
    const miss = db.calls.find((c) => c.sql.includes(`"RedirectMiss"`) && c.sql.includes("INSERT"))!;
    expect(miss.params?.slice(0, 2)).toEqual([["/gone"], [1]]);

    clock += 61_000;
    await store.resolve("/x"); // stale: reload in the background, still answers
    await new Promise((r) => setTimeout(r, 0));
    expect(db.loads()).toBe(2);
  });

  it("sends old links to hidden products to the garment's shop page, temporarily", async () => {
    const store = createRedirectStore({ query: fakeDb().query });
    expect(await store.resolve("/product/batman-cap")).toEqual({ toPath: "/shop/cap", statusCode: 302 });
    expect(await store.resolve("/product/lion")).toEqual({
      toPath: "/p/t-shirt/lion-heart",
      statusCode: 301,
    });
  });

  it("keeps working without a database", async () => {
    const store = createRedirectStore({
      query: async () => {
        throw new Error("down");
      },
    });
    const errors = console.error;
    console.error = () => {};
    try {
      expect(await store.resolve("/product/lion")).toBeNull();
      store.recordMiss("/x");
      await store.flush();
    } finally {
      console.error = errors;
    }
  });
});
