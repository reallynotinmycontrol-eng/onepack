/**
 * Search-engine data: absolute URLs and schema.org structured data (JSON-LD).
 * Pure functions so they can be unit-tested; pages render them with <JsonLd>.
 */
import { operator } from "@/content/legal.en";
import type { ListingDetail } from "@/lib/catalogue/queries";

/** The public site address (production's, also on staging, which is noindex). */
export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

export function absoluteUrl(pathOrUrl: string, base = siteUrl()): string {
  return /^https?:\/\//.test(pathOrUrl)
    ? pathOrUrl
    : `${base}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
}

const chf = (rappen: number) => (rappen / 100).toFixed(2);

/** The shop as a business: name, address, contact. On the home page. */
export function storeJsonLd(base = siteUrl()) {
  return {
    "@context": "https://schema.org",
    "@type": "ClothingStore",
    "@id": `${base}/#store`,
    name: "ONE·PAC",
    legalName: operator.legalName,
    slogan: "Print your story",
    url: `${base}/`,
    email: operator.email,
    ...(operator.phone ? { telephone: operator.phone } : {}),
    address: {
      "@type": "PostalAddress",
      streetAddress: operator.street,
      postalCode: operator.postcode,
      addressLocality: operator.city,
      addressCountry: "CH",
    },
    currenciesAccepted: "CHF",
    paymentAccepted: "Credit card, TWINT, Apple Pay, Google Pay, PayPal",
  };
}

export function websiteJsonLd(base = siteUrl()) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${base}/#website`,
    name: "ONE·PAC",
    url: `${base}/`,
    publisher: { "@id": `${base}/#store` },
  };
}

/** Breadcrumb trail. The last item (the current page) may have no link. */
export function breadcrumbJsonLd(items: { href?: string; label: string }[], base = siteUrl()) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.label,
      ...(item.href ? { item: absoluteUrl(item.href, base) } : {}),
    })),
  };
}

/**
 * A product page: one design on one garment. Prices are what the page shows (CHF incl. VAT);
 * when sizes cost different amounts, the range is given as an AggregateOffer.
 */
export function productJsonLd(listing: ListingDetail, base = siteUrl()) {
  const prices = listing.variants.map((v) => v.priceRappen);
  const low = prices.length ? Math.min(...prices) : listing.price.fromRappen;
  const high = prices.length ? Math.max(...prices) : listing.price.fromRappen;
  const url = absoluteUrl(listing.href, base);
  const common = {
    priceCurrency: "CHF",
    availability: "https://schema.org/InStock",
    itemCondition: "https://schema.org/NewCondition",
    url,
    seller: { "@id": `${base}/#store` },
  };
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": `${url}#product`,
    name: listing.seoTitle,
    description: listing.seoDescription,
    url,
    ...(listing.images.length
      ? { image: [...new Set(listing.images.map((i) => absoluteUrl(i.src, base)))] }
      : {}),
    brand: { "@type": "Brand", name: "ONE·PAC" },
    category: listing.garment.name,
    ...(listing.design.tags.length ? { keywords: listing.design.tags.join(", ") } : {}),
    ...(listing.colours.length ? { color: listing.colours.map((c) => c.name).join(", ") } : {}),
    ...(listing.sizes.length ? { size: listing.sizes.join(", ") } : {}),
    offers:
      low === high
        ? { "@type": "Offer", price: chf(low), ...common }
        : {
            "@type": "AggregateOffer",
            lowPrice: chf(low),
            highPrice: chf(high),
            offerCount: listing.variants.length,
            ...common,
          },
  };
}

/** Serialise for a <script type="application/ld+json">: "<" escaped so content can't close the tag. */
export function jsonLdString(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/**
 * Canonical address of a paginated listing: page 1 is the bare path; later pages keep only
 * `?page=N`, so search engines see every product while sort and filter variants fold together.
 */
export function pagedCanonical(path: string, page: number): string {
  return page > 1 ? `${path}?page=${page}` : path;
}
