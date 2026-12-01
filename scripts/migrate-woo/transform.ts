/**
 * Pure transform: WooCommerce snapshot + mapping → import plan + report.
 * No network, no database: it can be re-run offline as often as needed.
 */
import { checkLicensing } from "./licensing";
import type { Mapping } from "./mapping";
import { designKey, parseTitle, type GarmentCode } from "./parse-title";
import { decodeEntities, normalisePath, slugify, tidyTitle } from "./text";
import type { Snapshot, WooCategory, WooProduct } from "./woo-schema";

// ── Inputs from the database ─────────────────────────────────────────────────

export interface GarmentInfo {
  code: GarmentCode;
  slug: string;
  name: string;
  descriptionTemplate: string | null;
}

export interface CatalogueRefs {
  garments: GarmentInfo[];
  colours: { code: string; name: string }[];
  sizes: string[];
}

// ── Output ───────────────────────────────────────────────────────────────────

export interface PlannedTheme {
  slug: string;
  name: string;
  legacyWooCategoryId: number;
}

export interface PlannedDesign {
  slug: string;
  title: string;
  themeSlug: string | null;
  tags: string[];
  hiddenForLicensing: boolean;
  licensingNote: string | null;
}

export interface PlannedImage {
  sourceUrl: string;
  alt: string;
  colourCode: string | null;
  sortOrder: number;
}

export interface PlannedListing {
  designSlug: string;
  garmentCode: GarmentCode;
  legacyWooId: number;
  legacyUrl: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  images: PlannedImage[];
}

export type RedirectSource = "WOO_PRODUCT" | "WOO_CATEGORY" | "WOO_PAGE" | "MANUAL";

export interface PlannedRedirect {
  fromPath: string;
  toPath: string;
  source: RedirectSource;
}

export interface UnmappedUrl {
  path: string;
  kind: "product" | "category" | "tag" | "page";
  reason: string;
}

export interface TransformReport {
  productsIn: number;
  productsPublished: number;
  productsNotPublished: { id: number; title: string; status: string }[];
  productsSkippedByMapping: number[];
  unparsedTitles: { id: number; title: string; permalink: string }[];
  duplicates: { garment: GarmentCode; design: string; keptWooId: number; duplicateWooIds: number[] }[];
  designsOut: number;
  listingsOut: number;
  listingsByGarment: Record<string, number>;
  hiddenForLicensing: { design: string; reason: string }[];
  designsWithoutTheme: string[];
  themeConflicts: { design: string; themes: string[] }[];
  slugCollisions: { slug: string; designs: string[] }[];
  themes: string[];
  imagesPlanned: number;
  redirectsBySource: Record<string, number>;
  unmappedUrls: UnmappedUrl[];
  unknownColours: string[];
  unknownSizes: string[];
  observedPricesChf: Record<string, { min: number; max: number; products: number }>;
}

export interface ImportPlan {
  themes: PlannedTheme[];
  designs: PlannedDesign[];
  listings: PlannedListing[];
  redirects: PlannedRedirect[];
  report: TransformReport;
}

// ── Defaults ─────────────────────────────────────────────────────────────────

/** Where common WordPress/Woo pages go. mapping.pages overrides these. */
export const DEFAULT_PAGE_REDIRECTS: Record<string, string> = {
  home: "/",
  shop: "/shop",
  cart: "/cart",
  warenkorb: "/cart",
  checkout: "/cart",
  kasse: "/cart",
  "my-account": "/",
  "mein-konto": "/",
  about: "/about",
  "about-us": "/about",
  "uber-uns": "/about",
  "ueber-uns": "/about",
  contact: "/contact",
  "contact-us": "/contact",
  kontakt: "/contact",
  faq: "/faq",
  impressum: "/impressum",
  imprint: "/impressum",
  "privacy-policy": "/privacy",
  datenschutz: "/privacy",
  datenschutzerklarung: "/privacy",
  terms: "/terms",
  "terms-and-conditions": "/terms",
  agb: "/terms",
  "shipping-returns": "/shipping-returns",
  shipping: "/shipping-returns",
  versand: "/shipping-returns",
  "refund-policy": "/shipping-returns",
  refund_returns: "/shipping-returns",
  "return-policy": "/shipping-returns",
};

/** Category names/slugs that describe a garment rather than a theme. */
const GARMENT_CATEGORY_HINTS: [GarmentCode, RegExp][] = [
  ["HOODIEB", /hood(?:ie|y)s?[-\s]*back/i],
  ["HOODIEF", /hood(?:ie|y)s?/i],
  ["SWEAT", /sweat[-\s]*shirts?/i],
  ["SLEEVELESS", /sleeveless|tank[-\s]*tops?/i],
  ["TSHIRT", /^t[-\s]*shirts?$/i],
  ["CAP", /^(?:caps?|hats?)$/i],
];

/** Listing used when a URL or preview should represent "the design" (T-shirt first). */
export const GARMENT_PREFERENCE: GarmentCode[] = [
  "TSHIRT",
  "HOODIEF",
  "SWEAT",
  "SLEEVELESS",
  "HOODIEB",
  "CAP",
];

const DEFAULT_COLOUR_ALIASES: Record<string, string> = {
  black: "BLACK",
  schwarz: "BLACK",
  blue: "BLUE",
  blau: "BLUE",
  navy: "BLUE",
  "navy blue": "BLUE",
  "royal blue": "BLUE",
  green: "GREEN",
  grün: "GREEN",
  gruen: "GREEN",
  red: "RED",
  rot: "RED",
  white: "WHITE",
  weiss: "WHITE",
  weiß: "WHITE",
  yellow: "YELLOW",
  gelb: "YELLOW",
};

const COLOUR_ATTR = /^(?:pa_)?(?:colou?r|farbe)$/i;
const SIZE_ATTR = /^(?:pa_)?(?:size|grösse|grosse|größe|groesse)$/i;

// ── Transform ────────────────────────────────────────────────────────────────

interface ProductPick {
  product: WooProduct;
  garment: GarmentCode;
  designName: string;
}

export function transform(snapshot: Snapshot, mapping: Mapping, refs: CatalogueRefs): ImportPlan {
  const garmentByCode = new Map(refs.garments.map((g) => [g.code, g]));
  const colourCodes = new Set(refs.colours.map((c) => c.code));
  const sizeCodes = new Set(refs.sizes);
  const colourAliases = lowerKeys({ ...DEFAULT_COLOUR_ALIASES, ...mapping.colourAliases });
  const sizeAliases = lowerKeys(mapping.sizeAliases);

  const report: TransformReport = {
    productsIn: snapshot.products.length,
    productsPublished: 0,
    productsNotPublished: [],
    productsSkippedByMapping: [],
    unparsedTitles: [],
    duplicates: [],
    designsOut: 0,
    listingsOut: 0,
    listingsByGarment: {},
    hiddenForLicensing: [],
    designsWithoutTheme: [],
    themeConflicts: [],
    slugCollisions: [],
    themes: [],
    imagesPlanned: 0,
    redirectsBySource: {},
    unmappedUrls: [],
    unknownColours: [],
    unknownSizes: [],
    observedPricesChf: {},
  };

  const redirects = new Map<string, PlannedRedirect>();
  const addRedirect = (from: string, to: string, source: RedirectSource) => {
    const fromPath = normalisePath(from);
    const toPath = to.startsWith("http") ? to : normalisePath(to);
    if (fromPath === toPath) return;
    // First writer wins, except manual mapping (applied last, overrides).
    if (!redirects.has(fromPath) || source === "MANUAL")
      redirects.set(fromPath, { fromPath, toPath, source });
  };

  // ── Categories → themes / garments ──
  const categoriesById = new Map(snapshot.categories.map((c) => [c.id, c]));
  const categoryKind = new Map<number, { theme?: string; garment?: GarmentCode }>();
  const themes = new Map<string, PlannedTheme>();
  for (const cat of snapshot.categories) {
    const kind = classifyCategory(cat, categoriesById, mapping);
    categoryKind.set(cat.id, kind);
    if (kind.theme && !themes.has(kind.theme)) {
      const themeCat =
        cat.slug === kind.theme || cat.parent === 0 ? cat : (findTopLevel(cat, categoriesById) ?? cat);
      themes.set(kind.theme, {
        slug: kind.theme,
        name: tidyTitle(decodeEntities(themeCat.name)),
        legacyWooCategoryId: themeCat.id,
      });
    }
  }

  // ── Products → (garment, design) ──
  const picks: ProductPick[] = [];
  const unparsedProductPaths = new Map<number, string>();
  const knownColourMisses = new Set<string>();
  const knownSizeMisses = new Set<string>();

  for (const product of snapshot.products) {
    const title = decodeEntities(product.name);
    if (product.status !== "publish") {
      report.productsNotPublished.push({ id: product.id, title, status: product.status });
      continue;
    }
    report.productsPublished++;

    const override = mapping.products[String(product.id)] ?? mapping.products[`slug:${product.slug}`];
    if (override?.skip) {
      report.productsSkippedByMapping.push(product.id);
      if (override.redirectTo) addRedirect(product.permalink, override.redirectTo, "MANUAL");
      else unparsedProductPaths.set(product.id, product.permalink);
      continue;
    }

    const parsed = parseTitle(title);
    const garment = override?.garment ?? parsed?.garment ?? garmentFromCategories(product, categoryKind);
    const designName = override?.design ?? parsed?.design;
    if (!garment || !designName || !garmentByCode.has(garment)) {
      report.unparsedTitles.push({ id: product.id, title, permalink: product.permalink });
      if (override?.redirectTo) addRedirect(product.permalink, override.redirectTo, "MANUAL");
      else unparsedProductPaths.set(product.id, product.permalink);
      continue;
    }
    picks.push({ product, garment, designName: tidyTitle(designName) });

    // Price observations help settle the open pricing question.
    const price = Number.parseFloat(product.regular_price || product.price);
    if (Number.isFinite(price) && price > 0) {
      const o = (report.observedPricesChf[garment] ??= { min: price, max: price, products: 0 });
      o.min = Math.min(o.min, price);
      o.max = Math.max(o.max, price);
      o.products++;
    }

    // Attribute values we can't map are reported (not fatal).
    for (const v of snapshot.variations[String(product.id)] ?? []) {
      for (const a of v.attributes) {
        if (COLOUR_ATTR.test(a.name) && !mapColour(a.option, colourAliases, colourCodes)) {
          if (!(a.option.toLowerCase() in colourAliases)) knownColourMisses.add(a.option);
        }
        if (SIZE_ATTR.test(a.name) && !mapSize(a.option, sizeAliases, sizeCodes)) {
          if (!(a.option.toLowerCase() in sizeAliases)) knownSizeMisses.add(a.option);
        }
      }
    }
  }
  report.unknownColours = [...knownColourMisses].sort();
  report.unknownSizes = [...knownSizeMisses].sort();

  // ── Group by design ──
  const groups = new Map<string, ProductPick[]>();
  for (const pick of picks) {
    const key = designKey(pick.designName);
    groups.set(key, [...(groups.get(key) ?? []), pick]);
  }

  const designs: PlannedDesign[] = [];
  const listings: PlannedListing[] = [];
  const designSlugByKey = new Map<string, string>();
  const listingTarget = new Map<string, Map<GarmentCode, string>>(); // designSlug → garment → path
  const usedSlugs = new Map<string, string>(); // slug → design title

  // Deterministic order: by lowest Woo id in the group.
  const orderedGroups = [...groups.entries()].sort(
    ([, a], [, b]) => Math.min(...a.map((p) => p.product.id)) - Math.min(...b.map((p) => p.product.id)),
  );

  for (const [key, group] of orderedGroups) {
    const title = mostCommon(group.map((p) => p.designName));
    let slug = slugify(title) || `design-${Math.min(...group.map((p) => p.product.id))}`;
    if (usedSlugs.has(slug)) {
      report.slugCollisions.push({ slug, designs: [usedSlugs.get(slug)!, title] });
      let n = 2;
      while (usedSlugs.has(`${slug}-${n}`)) n++;
      slug = `${slug}-${n}`;
    }
    usedSlugs.set(slug, title);
    designSlugByKey.set(key, slug);

    // Theme: most frequent theme category across the design's products.
    const themeVotes = group.flatMap((p) =>
      p.product.categories.map((c) => categoryKind.get(c.id)?.theme).filter((t): t is string => !!t),
    );
    const distinctThemes = [...new Set(themeVotes)];
    const themeSlug = themeVotes.length ? mostCommon(themeVotes) : null;
    if (distinctThemes.length > 1) report.themeConflicts.push({ design: title, themes: distinctThemes });
    if (!themeSlug) report.designsWithoutTheme.push(title);

    const tags = [
      ...new Set(
        group.flatMap((p) => p.product.tags.map((t) => decodeEntities(t.name).trim().toLowerCase())),
      ),
    ].sort();

    // Licensing: title, tags and category names.
    const lic = checkLicensing(
      [
        title,
        ...group.map((p) => decodeEntities(p.product.name)),
        ...tags,
        ...group.flatMap((p) => p.product.categories.map((c) => decodeEntities(c.name))),
      ],
      mapping.licensing.extraKeywords,
    );
    const hidden = lic.hidden && !mapping.licensing.allow.includes(slug);
    if (hidden) report.hiddenForLicensing.push({ design: title, reason: lic.reason! });

    // One listing per garment; extra products for the same garment are duplicates.
    const byGarment = new Map<GarmentCode, ProductPick[]>();
    for (const p of group) byGarment.set(p.garment, [...(byGarment.get(p.garment) ?? []), p]);

    const targets = new Map<GarmentCode, string>();
    for (const [garment, products] of byGarment) {
      const [kept, ...dupes] = [...products].sort((a, b) => a.product.id - b.product.id);
      const g = garmentByCode.get(garment)!;
      const path = `/p/${g.slug}/${slug}`;
      targets.set(garment, path);
      if (dupes.length) {
        report.duplicates.push({
          garment,
          design: title,
          keptWooId: kept.product.id,
          duplicateWooIds: dupes.map((d) => d.product.id),
        });
      }
      for (const p of products) addRedirect(p.product.permalink, path, "WOO_PRODUCT");

      const images = collectImages(products, snapshot, colourAliases, colourCodes, `${title} ${g.name}`);
      report.imagesPlanned += images.length;
      const description = renderDescription(g, title);
      listings.push({
        designSlug: slug,
        garmentCode: garment,
        legacyWooId: kept.product.id,
        legacyUrl: kept.product.permalink,
        description,
        seoTitle: `${title} ${g.name}`,
        seoDescription: truncate(description, 155),
        images,
      });
      report.listingsByGarment[garment] = (report.listingsByGarment[garment] ?? 0) + 1;
    }
    listingTarget.set(slug, targets);

    designs.push({
      slug,
      title,
      themeSlug,
      tags,
      hiddenForLicensing: hidden,
      licensingNote: hidden ? `Auto-hidden at import: matched "${lic.reason}"` : null,
    });
  }

  // ── Unmapped products (no mapping and unparseable) ──
  for (const [, permalink] of unparsedProductPaths) {
    report.unmappedUrls.push({ path: normalisePath(permalink), kind: "product", reason: "title not parsed" });
  }

  // ── Category redirects ──
  const productsByCategory = new Map<number, ProductPick[]>();
  for (const pick of picks) {
    for (const c of pick.product.categories) {
      productsByCategory.set(c.id, [...(productsByCategory.get(c.id) ?? []), pick]);
    }
  }
  const garmentSlug = (code: GarmentCode) => garmentByCode.get(code)!.slug;

  const resolveCategory = (cat: WooCategory, seen = new Set<number>()): string | null => {
    if (seen.has(cat.id)) return null;
    seen.add(cat.id);
    const kind = categoryKind.get(cat.id) ?? {};
    if (kind.garment && garmentByCode.has(kind.garment)) return `/shop/${garmentSlug(kind.garment)}`;
    // A category whose products all share one design (Woo's per-design sub-categories) → that design.
    const members = productsByCategory.get(cat.id) ?? [];
    const keys = new Set(members.map((p) => designKey(p.designName)));
    if (keys.size === 1 && !(kind.theme && cat.parent === 0)) {
      const slug = designSlugByKey.get([...keys][0])!;
      const targets = listingTarget.get(slug)!;
      const g = GARMENT_PREFERENCE.find((code) => targets.has(code))!;
      return targets.get(g)!;
    }
    if (kind.theme) return `/themes/${kind.theme}`;
    if (cat.slug === "uncategorized" || cat.slug === "uncategorised") return "/shop";
    const parent = categoriesById.get(cat.parent);
    return parent ? resolveCategory(parent, seen) : null;
  };

  for (const cat of snapshot.categories) {
    const target = resolveCategory(cat);
    for (const base of mapping.categoryBases) {
      const path = categoryPath(cat, categoriesById, base);
      if (target) addRedirect(path, target, "WOO_CATEGORY");
      else
        report.unmappedUrls.push({
          path: normalisePath(path),
          kind: "category",
          reason: "no theme, garment or design",
        });
    }
  }

  // ── Tag archives → shop ──
  for (const tag of snapshot.tags) addRedirect(`/${mapping.tagBase}/${tag.slug}`, "/shop", "WOO_CATEGORY");

  // ── Pages ──
  const pageMap = { ...DEFAULT_PAGE_REDIRECTS, ...mapping.pages };
  for (const page of snapshot.pages) {
    if (page.status !== "publish") continue;
    const target = pageMap[page.slug];
    if (target) addRedirect(page.link, target, "WOO_PAGE");
    else if (normalisePath(page.link) !== "/") {
      report.unmappedUrls.push({
        path: normalisePath(page.link),
        kind: "page",
        reason: `no mapping for page "${page.slug}"`,
      });
    }
  }

  // ── Manual paths last (override everything) ──
  for (const [from, to] of Object.entries(mapping.paths)) addRedirect(from, to, "MANUAL");

  // A manual or later redirect may have covered an "unmapped" URL: drop those from the report.
  report.unmappedUrls = report.unmappedUrls.filter((u) => !redirects.has(u.path));

  const redirectList = [...redirects.values()].sort((a, b) => a.fromPath.localeCompare(b.fromPath));
  for (const r of redirectList)
    report.redirectsBySource[r.source] = (report.redirectsBySource[r.source] ?? 0) + 1;

  report.designsOut = designs.length;
  report.listingsOut = listings.length;
  report.themes = [...themes.keys()].sort();

  return { themes: [...themes.values()], designs, listings, redirects: redirectList, report };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function classifyCategory(
  cat: WooCategory,
  byId: Map<number, WooCategory>,
  mapping: Mapping,
): { theme?: string; garment?: GarmentCode } {
  if (mapping.garmentCategories[cat.slug]) return { garment: mapping.garmentCategories[cat.slug] };
  if (cat.slug in mapping.categoryThemes) {
    const theme = mapping.categoryThemes[cat.slug];
    return theme ? { theme } : {};
  }
  const name = decodeEntities(cat.name);
  for (const [code, re] of GARMENT_CATEGORY_HINTS)
    if (re.test(name) || re.test(cat.slug)) return { garment: code };
  if (cat.slug === "uncategorized" || cat.slug === "uncategorised") return {};
  // Top-level categories are themes; sub-categories inherit their top-level theme.
  if (cat.parent === 0) return { theme: slugify(name) };
  const top = findTopLevel(cat, byId);
  if (!top) return {};
  const topKind = classifyCategory(top, byId, mapping);
  return topKind.theme ? { theme: topKind.theme } : {};
}

function findTopLevel(cat: WooCategory, byId: Map<number, WooCategory>): WooCategory | null {
  let current: WooCategory | undefined = cat;
  const seen = new Set<number>();
  while (current && current.parent !== 0) {
    if (seen.has(current.id)) return null;
    seen.add(current.id);
    current = byId.get(current.parent);
  }
  return current ?? null;
}

function categoryPath(cat: WooCategory, byId: Map<number, WooCategory>, base: string): string {
  const parts: string[] = [];
  let current: WooCategory | undefined = cat;
  const seen = new Set<number>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    parts.unshift(current.slug);
    current = current.parent ? byId.get(current.parent) : undefined;
  }
  return `/${[base, ...parts].filter(Boolean).join("/")}`;
}

function garmentFromCategories(
  product: WooProduct,
  kinds: Map<number, { theme?: string; garment?: GarmentCode }>,
): GarmentCode | undefined {
  return product.categories.map((c) => kinds.get(c.id)?.garment).find(Boolean);
}

function collectImages(
  products: ProductPick[],
  snapshot: Snapshot,
  colourAliases: Record<string, string | null>,
  colourCodes: Set<string>,
  altBase: string,
): PlannedImage[] {
  const images: PlannedImage[] = [];
  const seen = new Set<string>();
  const push = (src: string, alt: string, colourCode: string | null) => {
    if (seen.has(src)) return;
    seen.add(src);
    images.push({ sourceUrl: src, alt: alt || altBase, colourCode, sortOrder: images.length });
  };
  for (const { product } of products) {
    for (const img of product.images) push(img.src, decodeEntities(img.alt), null);
    for (const v of snapshot.variations[String(product.id)] ?? []) {
      if (!v.image) continue;
      const colourAttr = v.attributes.find((a) => COLOUR_ATTR.test(a.name));
      const colour = colourAttr ? mapColour(colourAttr.option, colourAliases, colourCodes) : null;
      const colourName = colourAttr ? ` in ${tidyTitle(colourAttr.option)}` : "";
      push(v.image.src, decodeEntities(v.image.alt) || `${altBase}${colourName}`, colour);
    }
  }
  return images;
}

function mapColour(value: string, aliases: Record<string, string | null>, codes: Set<string>): string | null {
  const key = value.trim().toLowerCase();
  if (key in aliases) return aliases[key];
  const upper = key.toUpperCase();
  return codes.has(upper) ? upper : null;
}

function mapSize(value: string, aliases: Record<string, string | null>, codes: Set<string>): string | null {
  const key = value.trim().toLowerCase();
  if (key in aliases) return aliases[key];
  const upper = key.toUpperCase();
  return codes.has(upper) ? upper : null;
}

function renderDescription(g: GarmentInfo, designTitle: string): string {
  const template =
    g.descriptionTemplate ?? `{{design}} printed on a ${g.name.toLowerCase()}. Printed on demand in Zürich.`;
  return template.replaceAll("{{design}}", designTitle);
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

function mostCommon(values: string[]): string {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  // Ties go to the first seen value, keeping the output deterministic.
  return [...counts.entries()].reduce((best, cur) => (cur[1] > best[1] ? cur : best))[0];
}

function lowerKeys<T>(record: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(record).map(([k, v]) => [k.toLowerCase(), v]));
}
