/** Image references for catalogue pages. Sizes are pre-made WebP files on R2 (see scripts/migrate-woo/images.ts). */
import { LOCAL_ROUTE } from "@/lib/storage/constants";

export const CATALOGUE_WIDTHS = [400, 800, 1200] as const;

export interface CatalogueImage {
  src: string;
  srcSet?: string;
  /** Small version for thumbnails. */
  thumbSrc?: string;
  alt: string;
}

/**
 * Where catalogue images live: R2's public URL, or in development (no R2) the local
 * storage driver's route, filled by `pnpm migrate:woo images --local`.
 */
export function catalogueImageBase(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  if (env.R2_PUBLIC_URL) return env.R2_PUBLIC_URL;
  if (env.NODE_ENV !== "production" || env.STORAGE_DRIVER === "local") return LOCAL_ROUTE;
  return undefined;
}

/**
 * Build an image from an R2 key (preferred: gives a srcset) or a full URL.
 * Returns null if neither is available, or for a key when there is no image storage (`publicUrl` null).
 */
export function catalogueImage(
  ref: { r2Key?: string | null; url?: string | null },
  alt: string,
  publicUrl: string | null = catalogueImageBase() ?? null,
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
