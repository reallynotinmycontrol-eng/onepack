"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { CATALOGUE_TAG } from "@/lib/catalogue";
import { db } from "@/lib/db";
import {
  CatalogueError,
  deleteRedirect,
  dismissMiss,
  parseChf,
  parseChfDelta,
  reviewUpload,
  saveRedirect,
  saveSettings,
  setListingActive,
  updateDesign,
  updateGarment,
  updateShippingRate,
} from "./catalogue";
import { requireAdmin } from "./session";

export type FormState = { message?: string; ok?: boolean };

const id = z.string().min(1).max(40);
const checkbox = (form: FormData, name: string) => form.get(name) === "on";
const text = (form: FormData, name: string) => String(form.get(name) ?? "");

async function run(fn: () => Promise<void>, okMessage = "Saved."): Promise<FormState> {
  try {
    await fn();
  } catch (err) {
    if (err instanceof CatalogueError) return { message: err.message };
    if (err instanceof z.ZodError) return { message: err.issues[0]?.message ?? "Please check the form." };
    throw err;
  }
  refresh();
  return { ok: true, message: okMessage };
}

/** The storefront caches the catalogue; changes show on the next visit. */
function catalogueChanged() {
  updateTag(CATALOGUE_TAG);
}

// ── Designs (owner and production) ───────────────────────────────────────────

const designInput = z.object({
  title: z.string().trim().min(1, "Enter a title.").max(120),
  themeId: z.string().max(40),
  tags: z.string().max(600),
  licensingNote: z.string().max(500),
});

export async function saveDesignAction(_prev: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  return run(async () => {
    const designId = id.parse(form.get("designId"));
    const v = designInput.parse(Object.fromEntries(form));
    await updateDesign(
      db,
      designId,
      {
        title: v.title,
        themeId: v.themeId || null,
        tags: v.tags.split(","),
        active: checkbox(form, "active"),
        hiddenForLicensing: checkbox(form, "hiddenForLicensing"),
        licensingNote: v.licensingNote || null,
      },
      admin.id,
    );
    catalogueChanged();
  });
}

export async function toggleListingAction(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  await setListingActive(db, id.parse(form.get("listingId")), form.get("active") === "true", admin.id);
  catalogueChanged();
  refresh();
}

// ── Garments and prices (owner) ──────────────────────────────────────────────

export async function saveGarmentAction(_prev: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin(["OWNER"]);
  return run(async () => {
    const garmentId = id.parse(form.get("garmentId"));
    const base = parseChf(text(form, "basePrice"));
    if (base === null) throw new CatalogueError("BAD_PRICE", "Enter the price like 49.90.");
    const sizeDeltas: Record<string, number> = {};
    for (const [key, value] of form.entries()) {
      if (!key.startsWith("delta:")) continue;
      const d = parseChfDelta(String(value));
      if (d === null) throw new CatalogueError("BAD_PRICE", "Enter size adjustments like +2.00 or 0.");
      sizeDeltas[id.parse(key.slice(6))] = d;
    }
    await updateGarment(
      db,
      garmentId,
      {
        basePriceRappen: base,
        active: checkbox(form, "active"),
        descriptionTemplate: z.string().max(4000).parse(text(form, "descriptionTemplate")) || null,
        sizeDeltas,
      },
      admin.id,
    );
    catalogueChanged();
  });
}

// ── Settings and shipping (owner) ────────────────────────────────────────────

export async function saveSettingsAction(_prev: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin(["OWNER"]);
  return run(async () => {
    const rate = Number(text(form, "vatRate").replace(",", "."));
    if (!Number.isFinite(rate) || rate < 0 || rate > 99) {
      throw new CatalogueError("BAD_SETTING", "Enter the VAT rate in percent, like 8.1.");
    }
    const surcharge = parseChf(text(form, "secondSide"));
    if (surcharge === null) throw new CatalogueError("BAD_SETTING", "Enter the surcharge like 12.00.");
    const email = (name: string) =>
      z.string().trim().min(1, "Email texts can't be empty.").max(1000).parse(text(form, name));
    const changed = await saveSettings(
      db,
      {
        "vat.rateBasisPoints": Math.round(rate * 100),
        "vat.registered": checkbox(form, "vatRegistered"),
        "vat.number": z.string().trim().max(40).parse(text(form, "vatNumber")) || null,
        "pricing.secondSideSurchargeRappen": surcharge,
        "email.orderConfirmationIntro": email("orderConfirmationIntro"),
        "email.shippedIntro": email("shippedIntro"),
        "email.readyForPickupIntro": email("readyForPickupIntro"),
      },
      admin.id,
    );
    if (changed.length) catalogueChanged();
  });
}

export async function saveShippingRateAction(_prev: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin(["OWNER"]);
  return run(async () => {
    const price = parseChf(text(form, "price"));
    if (price === null) throw new CatalogueError("BAD_PRICE", "Enter the price like 9.00 (0 for free).");
    const freeRaw = text(form, "freeFrom").trim();
    const freeFrom = freeRaw ? parseChf(freeRaw) : null;
    if (freeRaw && freeFrom === null)
      throw new CatalogueError("BAD_PRICE", "Enter the free-shipping amount like 100.00, or leave it empty.");
    const day = (name: string) => {
      const v = text(form, name).trim();
      return v ? z.coerce.number().int().min(0).max(90).parse(v) : null;
    };
    await updateShippingRate(
      db,
      id.parse(form.get("rateId")),
      {
        priceRappen: price,
        freeFromRappen: freeFrom,
        minDays: day("minDays"),
        maxDays: day("maxDays"),
        active: checkbox(form, "active"),
      },
      admin.id,
    );
  });
}

// ── Redirects (owner) ────────────────────────────────────────────────────────

export async function saveRedirectAction(_prev: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin(["OWNER"]);
  return run(async () => {
    const from = z.string().trim().min(1, "Enter the old path.").max(300).parse(text(form, "from"));
    const to = z.string().trim().min(1, "Enter where it should go.").max(500).parse(text(form, "to"));
    const statusCode = text(form, "statusCode") === "302" ? 302 : 301;
    await saveRedirect(db, { from, to, statusCode }, admin.id);
  }, "Redirect saved.");
}

export async function deleteRedirectAction(form: FormData): Promise<void> {
  const admin = await requireAdmin(["OWNER"]);
  await deleteRedirect(db, id.parse(form.get("redirectId")), admin.id);
  refresh();
}

export async function dismissMissAction(form: FormData): Promise<void> {
  const admin = await requireAdmin(["OWNER"]);
  await dismissMiss(db, id.parse(form.get("missId")), admin.id);
  refresh();
}

// ── Uploads review (owner and production) ────────────────────────────────────

export async function reviewUploadAction(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const note = z.string().max(500).parse(text(form, "note"));
  await reviewUpload(db, id.parse(form.get("uploadId")), note || null, admin.id);
  refresh();
}
