/**
 * The proxy's SQL against a real database (TEST_DATABASE_URL, migrated).
 */
import { randomBytes } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRedirectStore } from "../store";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("redirect store (database)", () => {
  let pool: pg.Pool;
  const tag = randomBytes(4).toString("hex");
  const from = `/product/store-test-${tag}`;

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url, max: 2 });
    await pool.query(
      `INSERT INTO "Redirect" (id, "fromPath", "toPath", "statusCode", source, "updatedAt")
       VALUES ($1, $2, '/shop', 301, 'WOO_PRODUCT', now())`,
      [`r${tag}`, from],
    );
  });
  afterAll(async () => {
    await pool.query(`DELETE FROM "Redirect" WHERE "fromPath" = $1`, [from]);
    await pool.query(`DELETE FROM "RedirectMiss" WHERE path LIKE $1`, [`/gone-${tag}%`]);
    await pool.end();
  });

  it("serves redirects, counts hits and records misses", async () => {
    const store = createRedirectStore({ query: (sql, params) => pool.query(sql, params) });
    expect(await store.resolve(`${from.toUpperCase()}/`)).toEqual({ toPath: "/shop", statusCode: 301 });

    store.recordHit(from);
    store.recordHit(from);
    store.recordMiss(`/gone-${tag}-a`);
    store.recordMiss(`/gone-${tag}-a`);
    store.recordMiss(`/gone-${tag}-b`);
    await store.flush();
    store.recordMiss(`/gone-${tag}-a`);
    await store.flush();

    const r = await pool.query(`SELECT hits, "lastHitAt" FROM "Redirect" WHERE "fromPath" = $1`, [from]);
    expect(r.rows[0].hits).toBe(2);
    expect(r.rows[0].lastHitAt).not.toBeNull();
    const m = await pool.query(`SELECT path, hits FROM "RedirectMiss" WHERE path LIKE $1 ORDER BY path`, [
      `/gone-${tag}%`,
    ]);
    expect(m.rows).toEqual([
      { path: `/gone-${tag}-a`, hits: 3 },
      { path: `/gone-${tag}-b`, hits: 1 },
    ]);
  });

  it("stops adding new misses when the list is full, but still counts known ones", async () => {
    const store = createRedirectStore({ query: (sql, params) => pool.query(sql, params), maxMissRows: 0 });
    store.recordMiss(`/gone-${tag}-a`);
    store.recordMiss(`/gone-${tag}-c`);
    await store.flush();
    const m = await pool.query(`SELECT path, hits FROM "RedirectMiss" WHERE path LIKE $1 ORDER BY path`, [
      `/gone-${tag}%`,
    ]);
    expect(m.rows.map((r) => `${r.path}:${r.hits}`)).toEqual([`/gone-${tag}-a:4`, `/gone-${tag}-b:1`]);
  });
});
