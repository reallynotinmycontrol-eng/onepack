/**
 * Catalogue admin: designs, garments and prices, settings, shipping rates, redirects
 * and the uploads review. Plain functions taking a Prisma client (tested on a real
 * database); the server actions only parse input, check the role and call these.
 * Every change writes an AuditLog entry.
 */
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { normalisePath } from "@/lib/paths";
import { parseSetting, settingDefaults, type SettingKey } from "@/lib/settings";
import { audit } from "./accounts";

type Db = PrismaClient;

export class CatalogueError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** "49.99", "49.9", "49" or "49,95" → 4999 rappen. Null if it isn't a CHF amount. */
export function parseChf(input: string): number | null {
  const m = /^\s*(\d{1,6})(?:[.,](\d{1,2}))?\s*$/.exec(input);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "0").padEnd(2, "0"));
}

/** Signed amount for price adjustments: "+2", "-1.50", "0". */
export function parseChfDelta(input: string): number | null {
  const m = /^\s*([+-]?)\s*(.*)$/.exec(input);
  const abs = parseChf(m?.[2] ?? "");
  if (abs === null) return null;
  return m?.[1] === "-" ? -abs : abs;
}

// ── Designs ──────────────────────────────────────────────────────────────────

export const DESIGN_FILTERS = ["all", "visible", "hidden-licensing", "inactive", "no-artwork"] as const;
export type DesignFilter = (typeof DESIGN_FILTERS)[number];
export const DESIGNS_PER_PAGE = 50;

export async function listDesigns(
  db: Db,
  opts: { q?: string; theme?: string; filter?: DesignFilter; page?: number },
) {
  const q = opts.q?.trim().slice(0, 100);
  const where: Prisma.DesignWhereInput = {
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { slug: { contains: q, mode: "insensitive" } },
            { tags: { has: q.toLowerCase() } },
            ...(/^\d+$/.test(q) ? [{ number: Number(q) }] : []),
          ],
        }
      : {}),
    ...(opts.theme ? { theme: { slug: opts.theme } } : {}),
    ...(opts.filter === "visible" ? { active: true, hiddenForLicensing: false } : {}),
    ...(opts.filter === "hidden-licensing" ? { hiddenForLicensing: true } : {}),
    ...(opts.filter === "inactive" ? { active: false } : {}),
    ...(opts.filter === "no-artwork" ? { artworkUrl: null } : {}),
  };
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  const [rows, total] = await Promise.all([
    db.design.findMany({
      where,
      orderBy: { number: "asc" },
      skip: (page - 1) * DESIGNS_PER_PAGE,
      take: DESIGNS_PER_PAGE,
      select: {
        id: true,
        number: true,
        title: true,
        slug: true,
        previewUrl: true,
        artworkUrl: true,
        active: true,
        hiddenForLicensing: true,
        theme: { select: { name: true } },
        _count: { select: { listings: true } },
      },
    }),
    db.design.count({ where }),
  ]);
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / DESIGNS_PER_PAGE)) };
}

export async function getDesign(db: Db, id: string) {
  return db.design.findUnique({
    where: { id },
    include: {
      theme: true,
      listings: {
        orderBy: { garment: { sortOrder: "asc" } },
        select: {
          id: true,
          active: true,
          legacyUrl: true,
          garment: { select: { name: true, slug: true, active: true } },
          _count: { select: { images: true } },
        },
      },
    },
  });
}

export interface DesignInput {
  title: string;
  themeId: string | null;
  tags: string[];
  active: boolean;
  hiddenForLicensing: boolean;
  licensingNote: string | null;
}

export async function updateDesign(db: Db, id: string, input: DesignInput, actorId: string): Promise<void> {
  const before = await db.design.findUnique({ where: { id } });
  if (!before) throw new CatalogueError("NOT_FOUND", "Design not found.");
  const tags = [...new Set(input.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 30);
  const data = {
    title: input.title.trim(),
    themeId: input.themeId,
    tags,
    active: input.active,
    hiddenForLicensing: input.hiddenForLicensing,
    licensingNote: input.licensingNote?.trim() || null,
  };
  const changed = Object.fromEntries(
    Object.entries(data).filter(
      ([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k as keyof typeof before]),
    ),
  );
  if (Object.keys(changed).length === 0) return;
  await db.$transaction(async (tx) => {
    await tx.design.update({ where: { id }, data });
    await audit(tx, actorId, "design.updated", "Design", id, changed);
  });
}

export async function setListingActive(db: Db, listingId: string, active: boolean, actorId: string) {
  await db.$transaction(async (tx) => {
    const l = await tx.listing.update({
      where: { id: listingId },
      data: { active },
      select: { designId: true },
    });
    await audit(tx, actorId, active ? "listing.shown" : "listing.hidden", "Listing", listingId, {
      designId: l.designId,
    });
  });
}

export async function setDesignArtwork(db: Db, id: string, artworkUrl: string, actorId: string) {
  await db.$transaction(async (tx) => {
    await tx.design.update({ where: { id }, data: { artworkUrl } });
    await audit(tx, actorId, "design.artwork_uploaded", "Design", id, { artworkUrl });
  });
}

// ── Garments and prices ──────────────────────────────────────────────────────

export async function listGarments(db: Db) {
  const [garments, sizes] = await Promise.all([
    db.garment.findMany({
      orderBy: { sortOrder: "asc" },
      include: {
        printAreas: { orderBy: { side: "asc" } },
        variants: { select: { sizeId: true, priceDeltaRappen: true, active: true } },
        _count: { select: { listings: true } },
      },
    }),
    db.size.findMany({ orderBy: { sortOrder: "asc" } }),
  ]);
  return garments.map((g) => ({
    ...g,
    sizeDeltas: sizes.map((s) => {
      const deltas = [...new Set(g.variants.filter((v) => v.sizeId === s.id).map((v) => v.priceDeltaRappen))];
      return {
        sizeId: s.id,
        code: s.code,
        deltaRappen: deltas.length === 1 ? deltas[0] : deltas.length ? null : 0,
      };
    }),
  }));
}

export interface GarmentInput {
  basePriceRappen: number;
  active: boolean;
  descriptionTemplate: string | null;
  /** Price adjustment per size id, applied to every colour of that size. */
  sizeDeltas: Record<string, number>;
}

export async function updateGarment(db: Db, id: string, input: GarmentInput, actorId: string): Promise<void> {
  if (input.basePriceRappen < 100 || input.basePriceRappen > 100_000) {
    throw new CatalogueError("BAD_PRICE", "The price must be between CHF 1 and CHF 1,000.");
  }
  for (const d of Object.values(input.sizeDeltas)) {
    if (Math.abs(d) > 50_000 || input.basePriceRappen + d < 100) {
      throw new CatalogueError("BAD_PRICE", "A size adjustment makes the price too low or too high.");
    }
  }
  const before = await db.garment.findUnique({ where: { id } });
  if (!before) throw new CatalogueError("NOT_FOUND", "Garment not found.");
  await db.$transaction(async (tx) => {
    await tx.garment.update({
      where: { id },
      data: {
        basePriceRappen: input.basePriceRappen,
        active: input.active,
        descriptionTemplate: input.descriptionTemplate?.trim() || null,
      },
    });
    for (const [sizeId, delta] of Object.entries(input.sizeDeltas)) {
      await tx.garmentVariant.updateMany({
        where: { garmentId: id, sizeId },
        data: { priceDeltaRappen: delta },
      });
    }
    await audit(tx, actorId, "garment.updated", "Garment", id, {
      basePriceRappen: { from: before.basePriceRappen, to: input.basePriceRappen },
      active: input.active,
      sizeDeltas: input.sizeDeltas,
    });
  });
}

// ── Settings and shipping ────────────────────────────────────────────────────

export async function readSettings(db: Db) {
  const rows = await db.setting.findMany();
  const values = { ...settingDefaults } as Record<SettingKey, unknown>;
  for (const r of rows) {
    if (r.key in settingDefaults) {
      try {
        values[r.key as SettingKey] = parseSetting(r.key as SettingKey, r.value);
      } catch {
        // keep the default
      }
    }
  }
  return values as typeof settingDefaults;
}

export async function saveSettings(
  db: Db,
  input: Partial<{ [K in SettingKey]: unknown }>,
  actorId: string,
): Promise<string[]> {
  const current = await readSettings(db);
  const changed: string[] = [];
  const parsed: [SettingKey, unknown][] = [];
  for (const [key, value] of Object.entries(input) as [SettingKey, unknown][]) {
    if (!(key in settingDefaults)) throw new CatalogueError("BAD_SETTING", `Unknown setting ${key}`);
    let v: unknown;
    try {
      v = parseSetting(key, value);
    } catch {
      throw new CatalogueError("BAD_SETTING", `Invalid value for ${key}`);
    }
    if (JSON.stringify(v) !== JSON.stringify(current[key])) parsed.push([key, v]);
  }
  await db.$transaction(async (tx) => {
    for (const [key, v] of parsed) {
      await tx.setting.upsert({
        where: { key },
        create: { key, value: v as Prisma.InputJsonValue },
        update: { value: v as Prisma.InputJsonValue },
      });
      await audit(tx, actorId, "setting.updated", "Setting", key, { from: current[key], to: v });
      changed.push(key);
    }
  });
  return changed;
}

export async function listShipping(db: Db) {
  return db.shippingZone.findMany({
    orderBy: { sortOrder: "asc" },
    include: { rates: { orderBy: { sortOrder: "asc" } } },
  });
}

export interface ShippingRateInput {
  priceRappen: number;
  freeFromRappen: number | null;
  minDays: number | null;
  maxDays: number | null;
  active: boolean;
}

export async function updateShippingRate(db: Db, id: string, input: ShippingRateInput, actorId: string) {
  if (input.minDays !== null && input.maxDays !== null && input.minDays > input.maxDays) {
    throw new CatalogueError("BAD_DAYS", "The earliest delivery day must not be after the latest.");
  }
  await db.$transaction(async (tx) => {
    const before = await tx.shippingRate.findUniqueOrThrow({ where: { id } });
    await tx.shippingRate.update({ where: { id }, data: input });
    await audit(tx, actorId, "shipping_rate.updated", "ShippingRate", id, {
      from: { priceRappen: before.priceRappen, freeFromRappen: before.freeFromRappen, active: before.active },
      to: input,
    });
  });
}

// ── Redirects ────────────────────────────────────────────────────────────────

/** Paths that must never be redirected away (the shop itself). */
const PROTECTED = [/^\/admin(\/|$)/, /^\/api(\/|$)/, /^\/_next(\/|$)/];

export function checkRedirect(fromRaw: string, toRaw: string): { fromPath: string; toPath: string } {
  const fromPath = normalisePath(fromRaw.trim());
  const to = toRaw.trim();
  const toPath = /^https:\/\//.test(to) ? to : normalisePath(to);
  if (fromPath === "/" || PROTECTED.some((r) => r.test(fromPath))) {
    throw new CatalogueError("BAD_FROM", "That path can't be redirected.");
  }
  if (fromPath === toPath) throw new CatalogueError("LOOP", "A redirect can't point to itself.");
  if (fromPath.length > 300 || toPath.length > 500)
    throw new CatalogueError("TOO_LONG", "That path is too long.");
  return { fromPath, toPath };
}

export async function listRedirects(
  db: Db,
  opts: { q?: string; source?: string; page?: number },
  perPage = 50,
) {
  const q = opts.q?.trim().toLowerCase().slice(0, 200);
  const where: Prisma.RedirectWhereInput = {
    ...(q ? { OR: [{ fromPath: { contains: q } }, { toPath: { contains: q } }] } : {}),
    ...(opts.source && ["WOO_PRODUCT", "WOO_CATEGORY", "WOO_PAGE", "MANUAL"].includes(opts.source)
      ? { source: opts.source as "MANUAL" }
      : {}),
  };
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  const [rows, total] = await Promise.all([
    db.redirect.findMany({
      where,
      orderBy: [{ hits: "desc" }, { fromPath: "asc" }],
      skip: (page - 1) * perPage,
      take: perPage,
    }),
    db.redirect.count({ where }),
  ]);
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / perPage)) };
}

export const MAX_REDIRECT_HOPS = 5;

/**
 * Where a path finally leads, following chains (A → B → C) up to MAX_REDIRECT_HOPS,
 * so visitors get one hop even when redirects were added at different times.
 */
export async function resolveRedirect(
  db: Pick<Db, "redirect">,
  path: string,
): Promise<{ toPath: string; statusCode: number } | null> {
  let current = normalisePath(path);
  let first: { statusCode: number } | null = null;
  const seen = new Set([current]);
  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop++) {
    const r = await db.redirect.findUnique({
      where: { fromPath: current },
      select: { toPath: true, statusCode: true },
    });
    if (!r) break;
    first ??= r;
    if (/^https:\/\//.test(r.toPath)) return { toPath: r.toPath, statusCode: first.statusCode };
    if (seen.has(r.toPath)) return null; // a loop: serve the page (or its 404) instead
    seen.add(r.toPath);
    current = r.toPath;
  }
  return first ? { toPath: current, statusCode: first.statusCode } : null;
}

export async function saveRedirect(
  db: Db,
  input: { from: string; to: string; statusCode: 301 | 302 },
  actorId: string,
) {
  const { fromPath, toPath } = checkRedirect(input.from, input.to);
  // Refuse loops: follow the target's own chain and make sure it never comes back here.
  let cursor = toPath;
  for (let hop = 0; hop < MAX_REDIRECT_HOPS + 1; hop++) {
    const next = await db.redirect.findUnique({ where: { fromPath: cursor }, select: { toPath: true } });
    if (!next) break;
    if (next.toPath === fromPath) throw new CatalogueError("LOOP", "That would create a redirect loop.");
    cursor = next.toPath;
  }
  await db.$transaction(async (tx) => {
    const r = await tx.redirect.upsert({
      where: { fromPath },
      create: { fromPath, toPath, statusCode: input.statusCode, source: "MANUAL" },
      update: { toPath, statusCode: input.statusCode },
    });
    await tx.redirectMiss.deleteMany({ where: { path: fromPath } });
    await audit(tx, actorId, "redirect.saved", "Redirect", r.id, { fromPath, toPath });
  });
  return { fromPath, toPath };
}

export async function deleteRedirect(db: Db, id: string, actorId: string) {
  await db.$transaction(async (tx) => {
    const r = await tx.redirect.delete({ where: { id } });
    await audit(tx, actorId, "redirect.deleted", "Redirect", id, { fromPath: r.fromPath, toPath: r.toPath });
  });
}

export async function listMisses(db: Db, take = 50) {
  return db.redirectMiss.findMany({ orderBy: [{ hits: "desc" }, { lastSeen: "desc" }], take });
}

export async function dismissMiss(db: Db, id: string, actorId: string) {
  await db.$transaction(async (tx) => {
    const m = await tx.redirectMiss.delete({ where: { id } });
    await audit(tx, actorId, "redirect_miss.dismissed", "RedirectMiss", id, { path: m.path });
  });
}

// ── Uploads review ───────────────────────────────────────────────────────────

/**
 * Customer images in paid orders, unreviewed first: staff check them for rights
 * problems or offensive content before printing.
 */
export async function listUploadsForReview(db: Db, opts: { reviewed?: boolean; take?: number }) {
  return db.upload.findMany({
    where: {
      status: "READY",
      reviewedAt: opts.reviewed ? { not: null } : null,
      customisations: { some: { orderItems: { some: {} } } },
    },
    orderBy: { createdAt: opts.reviewed ? "desc" : "asc" },
    take: opts.take ?? 60,
    select: {
      id: true,
      r2Key: true,
      originalName: true,
      mimeType: true,
      widthPx: true,
      heightPx: true,
      createdAt: true,
      reviewedAt: true,
      reviewNote: true,
      customisations: {
        select: {
          minDpi: true,
          orderItems: { select: { order: { select: { number: true, status: true } } }, take: 3 },
        },
        take: 3,
      },
    },
  });
}

export async function reviewUpload(db: Db, id: string, note: string | null, actorId: string) {
  await db.$transaction(async (tx) => {
    await tx.upload.update({
      where: { id },
      data: { reviewedAt: new Date(), reviewNote: note?.trim().slice(0, 500) || null },
    });
    await audit(tx, actorId, "upload.reviewed", "Upload", id, note ? { note } : undefined);
  });
}
