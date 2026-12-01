/** Image references for catalogue pages. Sizes are pre-made WebP files on R2 (see scripts/migrate-woo/images.ts). */

export const CATALOGUE_WIDTHS = [400, 800, 1200] as const;

export interface CatalogueImage {
  src: string;
  srcSet?: string;
  /** Small version for thumbnails. */
  thumbSrc?: string;
  alt: string;
}

/**
 * Build an image from an R2 key (preferred: gives a srcset) or a full URL.
 * Returns null if neither is available or R2_PUBLIC_URL is not configured.
 */
export function catalogueImage(
  ref: { r2Key?: string | null; url?: string | null },
  alt: string,
  publicUrl = process.env.R2_PUBLIC_URL,
): CatalogueImage | null {
  if (ref.r2Key && publicUrl) {
    const base = `${publicUrl.replace(/\/+$/, "")}/${ref.r2Key}`;
    return {
      src: `${base}/800.webp`,
      srcSet: CATALOGUE_WIDTHS.map((w) => `${base}/${w}.webp ${w}w`).join(", "),
      thumbSrc: `${base}/400.webp`,
      alt,
    };
  }
  if (ref.url) return { src: ref.url, alt };
  return null;
}
