/**
 * The request proxy's view of the redirect table: held in memory and reloaded every
 * minute, so serving an old URL costs no database query. Hits and "not found" paths are
 * counted in memory and written in one batch every few seconds.
 *
 * Takes a plain `query` function (pg), not Prisma: the proxy is bundled on its own and
 * should stay small. Never throws into a request: if the database is down, visitors
 * simply get the page (or its 404) without redirects.
 */
import { randomBytes } from "node:crypto";
import { normalisePath } from "@/lib/paths";
import { avoidHiddenTarget, resolveChain, type RedirectRule } from "./resolve";

export type Query = (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;

export interface StoreOptions {
  query: Query;
  now?: () => number;
  /** How long the in-memory table is used before it is reloaded. */
  ttlMs?: number;
  /** Minimum time between batch writes of hits and misses. */
  flushMs?: number;
  /** Stop adding new "not found" paths once the table holds this many (old ones still count up). */
  maxMissRows?: number;
  /** Distinct paths kept in memory between writes (protects memory from scanners). */
  maxBuffered?: number;
}

export function createRedirectStore(opts: StoreOptions) {
  const now = opts.now ?? Date.now;
  const ttlMs = opts.ttlMs ?? 60_000;
  const flushMs = opts.flushMs ?? 10_000;
  const maxMissRows = opts.maxMissRows ?? 5_000;
  const maxBuffered = opts.maxBuffered ?? 1_000;

  let table: Map<string, RedirectRule> | null = null;
  /** Product pages that exist but aren't shown, with where to send visitors instead. */
  let unavailable = new Map<string, string>();
  let loadedAt = 0;
  let loading: Promise<void> | null = null;
  let lastFlush = now();
  let flushing: Promise<void> | null = null;
  const hits = new Map<string, number>();
  const misses = new Map<string, number>();

  async function load() {
    const { rows } = await opts.query(`SELECT "fromPath", "toPath", "statusCode" FROM "Redirect"`);
    table = new Map(
      rows.map((r) => [String(r.fromPath), { toPath: String(r.toPath), statusCode: Number(r.statusCode) }]),
    );
    // Same rule as the catalogue's `visibleListing`: listing, design and garment all on,
    // and the design not hidden for licensing.
    const hidden = await opts.query(
      `SELECT '/p/' || g.slug || '/' || d.slug AS path,
              CASE WHEN g.active THEN '/shop/' || g.slug ELSE '/shop' END AS fallback
       FROM "Listing" l JOIN "Design" d ON d.id = l."designId" JOIN "Garment" g ON g.id = l."garmentId"
       WHERE NOT (l.active AND d.active AND g.active AND NOT d."hiddenForLicensing")`,
    );
    unavailable = new Map(hidden.rows.map((r) => [String(r.path), String(r.fallback)]));
    loadedAt = now();
  }

  /** The table, loading it on first use and refreshing it in the background when stale. */
  async function current(): Promise<Map<string, RedirectRule> | null> {
    const stale = now() - loadedAt > ttlMs;
    if (stale && !loading) {
      loading = load()
        .catch((err) => console.error("[redirects] could not load the redirect table:", err?.message ?? err))
        .finally(() => (loading = null));
    }
    if (!table && loading) await loading;
    return table;
  }

  function bump(map: Map<string, number>, key: string) {
    if (!map.has(key) && map.size >= maxBuffered) return;
    map.set(key, (map.get(key) ?? 0) + 1);
  }

  async function writeBatch() {
    const h = [...hits];
    const m = [...misses];
    hits.clear();
    misses.clear();
    if (h.length) {
      await opts.query(
        `UPDATE "Redirect" r SET hits = r.hits + v.n, "lastHitAt" = now()
         FROM (SELECT unnest($1::text[]) AS p, unnest($2::int[]) AS n) v WHERE r."fromPath" = v.p`,
        [h.map(([p]) => p), h.map(([, n]) => n)],
      );
    }
    if (m.length) {
      const { rows } = await opts.query(`SELECT count(*)::int AS n FROM "RedirectMiss"`);
      const room = Number(rows[0]?.n ?? 0) < maxMissRows;
      const params = [
        m.map(([p]) => p),
        m.map(([, n]) => n),
        m.map(() => `m${randomBytes(12).toString("hex")}`),
      ];
      await opts.query(
        room
          ? `INSERT INTO "RedirectMiss" (id, path, hits)
             SELECT * FROM unnest($3::text[], $1::text[], $2::int[])
             ON CONFLICT (path) DO UPDATE SET hits = "RedirectMiss".hits + excluded.hits, "lastSeen" = now()`
          : `UPDATE "RedirectMiss" r SET hits = r.hits + v.n, "lastSeen" = now()
             FROM (SELECT unnest($1::text[]) AS p, unnest($2::int[]) AS n, unnest($3::text[]) AS id) v
             WHERE r.path = v.p`,
        params,
      );
    }
  }

  return {
    /** Where an old path should go now, or null. */
    async resolve(path: string): Promise<RedirectRule | null> {
      const t = await current();
      if (!t || t.size === 0) return null;
      return avoidHiddenTarget(await resolveChain((p) => t.get(p), path), unavailable);
    },

    recordHit(path: string) {
      bump(hits, normalisePath(path));
    },

    recordMiss(path: string) {
      bump(misses, normalisePath(path));
    },

    /** Writes the counters if the last write is long enough ago; returns the write to wait for. */
    flushIfDue(): Promise<void> | null {
      if (flushing || (!hits.size && !misses.size) || now() - lastFlush < flushMs) return null;
      lastFlush = now();
      flushing = writeBatch()
        .catch((err) => console.error("[redirects] could not record hits/misses:", err?.message ?? err))
        .finally(() => (flushing = null));
      return flushing;
    },

    /** For tests: write whatever is buffered now. */
    async flush() {
      await flushing;
      lastFlush = 0;
      await this.flushIfDue();
    },
  };
}

export type RedirectStore = ReturnType<typeof createRedirectStore>;
