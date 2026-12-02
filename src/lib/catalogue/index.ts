import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import type { Sort } from "./params";
import * as q from "./queries";
import { parseSetting, settingDefaults } from "@/lib/settings";

/**
 * Cached catalogue reads for pages. Tagged so admin edits (module 7) can call
 * revalidateTag(CATALOGUE_TAG). Pages call these only after a runtime API
 * (params, searchParams or connection()) so nothing hits the database at build
 * time: the Docker build has no database.
 */
export const CATALOGUE_TAG = "catalogue";

function tagged() {
  cacheLife("minutes");
  cacheTag(CATALOGUE_TAG);
}

export async function getGarments() {
  "use cache";
  tagged();
  return q.listGarments(db);
}

export async function getGarment(slug: string) {
  "use cache";
  tagged();
  return q.getGarment(db, slug);
}

export async function getThemes() {
  "use cache";
  tagged();
  return q.listThemes(db);
}

export async function getTheme(slug: string) {
  "use cache";
  tagged();
  return q.getTheme(db, slug);
}

export async function getDesignCards(sort: Sort, themeSlug?: string) {
  "use cache";
  tagged();
  return q.listDesignCards(db, { sort, themeSlug });
}

export async function getGarmentCards(garmentSlug: string, sort: Sort) {
  "use cache";
  tagged();
  return q.listGarmentCards(db, garmentSlug, sort);
}

export async function getListing(garmentSlug: string, designSlug: string) {
  "use cache";
  tagged();
  return q.getListingDetail(db, garmentSlug, designSlug);
}

export async function getShippingFrom() {
  "use cache";
  tagged();
  return q.cheapestSwissShipping(db);
}

export async function getShippingRates() {
  "use cache";
  tagged();
  return q.listShippingRates(db);
}

export type { GarmentSummary, ListingDetail, ProductCardData, ThemeSummary } from "./queries";

/** VAT registration and number (Impressum, receipts). Admin setting changes refresh it. */
export async function getVatInfo(): Promise<{ registered: boolean; number: string | null }> {
  "use cache";
  tagged();
  const rows = await db.setting.findMany({ where: { key: { in: ["vat.registered", "vat.number"] } } });
  const read = <K extends "vat.registered" | "vat.number">(key: K) => {
    const row = rows.find((r) => r.key === key);
    try {
      return row ? parseSetting(key, row.value) : settingDefaults[key];
    } catch {
      return settingDefaults[key];
    }
  };
  return { registered: read("vat.registered"), number: read("vat.number") };
}

export async function getSitemapListings() {
  "use cache";
  tagged();
  return q.listSitemapListings(db);
}
