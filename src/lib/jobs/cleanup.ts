/**
 * Nightly cleanup (pg-boss schedule): removes what customers left behind, never
 * anything that belongs to an order.
 *
 *  - expired carts (their items go with them);
 *  - customisations in no cart and no order, older than CUSTOMISATION_DAYS, with
 *    their preview and print files;
 *  - uploads used by no customisation, older than UPLOAD_HOURS, with their file.
 *
 * Works in batches so one run never holds the database for long.
 */
import type { PrismaClient } from "@/generated/prisma/client";
import { storageKeyFor } from "@/lib/print/job";

export const CUSTOMISATION_DAYS = 30;
export const UPLOAD_HOURS = 48;
const BATCH = 500;

export interface CleanupStorage {
  delete(key: string): Promise<void>;
}

export interface CleanupResult {
  carts: number;
  customisations: number;
  uploads: number;
  files: number;
}

export async function runCleanup(
  db: PrismaClient,
  storage: CleanupStorage,
  opts: { now?: Date; publicBase?: string } = {},
): Promise<CleanupResult> {
  const now = opts.now ?? new Date();
  const result: CleanupResult = { carts: 0, customisations: 0, uploads: 0, files: 0 };
  const remove = async (key: string | null) => {
    if (!key) return;
    try {
      await storage.delete(key);
      result.files++;
    } catch (err) {
      console.error("[cleanup] could not delete", key, err);
    }
  };

  // 1. Expired carts. Checkout attempts keep their snapshot; their cart link is cleared by the FK.
  result.carts = (await db.cart.deleteMany({ where: { expiresAt: { lt: now } } })).count;

  // 2. Abandoned customer designs.
  const cutoff = new Date(now.getTime() - CUSTOMISATION_DAYS * 86_400_000);
  const designs = await db.customisation.findMany({
    where: { createdAt: { lt: cutoff }, cartItems: { none: {} }, orderItems: { none: {} } },
    select: { id: true, sides: { select: { previewUrl: true, printFileUrl: true } } },
    take: BATCH,
  });
  // A Stripe payment page can stay open for 24 h after the cart is gone: keep designs a recent
  // checkout refers to, so its webhook can still create the order.
  const recent = await db.checkoutAttempt.findMany({
    where: { createdAt: { gt: new Date(now.getTime() - 48 * 3_600_000) } },
    select: { snapshot: true },
  });
  const inCheckout = JSON.stringify(recent.map((r) => r.snapshot));
  const doomed = designs.filter((d) => !inCheckout.includes(d.id));
  if (doomed.length) {
    result.customisations = (
      await db.customisation.deleteMany({
        where: { id: { in: doomed.map((d) => d.id) }, cartItems: { none: {} }, orderItems: { none: {} } },
      })
    ).count;
    // Only remove files of designs that are really gone (one may have been added to a cart meanwhile).
    const kept = new Set(
      (
        await db.customisation.findMany({
          where: { id: { in: doomed.map((d) => d.id) } },
          select: { id: true },
        })
      ).map((c) => c.id),
    );
    for (const d of doomed) {
      if (kept.has(d.id)) continue;
      for (const s of d.sides) {
        await remove(s.previewUrl ? storageKeyFor(s.previewUrl, opts.publicBase) : null);
        await remove(s.printFileUrl);
      }
    }
  }

  // 3. Uploads nobody used (or that were abandoned half-way). Runs after step 2, which frees some.
  const uploadCutoff = new Date(now.getTime() - UPLOAD_HOURS * 3_600_000);
  const uploads = await db.upload.findMany({
    where: { createdAt: { lt: uploadCutoff }, customisations: { none: {} } },
    select: { id: true, r2Key: true },
    take: BATCH,
  });
  if (uploads.length) {
    result.uploads = (await db.upload.deleteMany({ where: { id: { in: uploads.map((u) => u.id) } } })).count;
    for (const u of uploads) await remove(u.r2Key);
  }
  return result;
}
