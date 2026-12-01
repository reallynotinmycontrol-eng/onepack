import type { CatalogueImage } from "@/lib/catalogue/image";
import { cn } from "@/lib/cn";

/**
 * Catalogue photo using the pre-made WebP sizes on R2. A plain <img> on purpose:
 * next/image optimisation is off (no sharp per request), and this keeps srcset.
 */
export function CatalogueImg({
  image,
  sizes,
  priority = false,
  className,
}: {
  image: CatalogueImage;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={image.src}
      srcSet={image.srcSet}
      sizes={image.srcSet ? sizes : undefined}
      alt={image.alt}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      className={cn("size-full object-cover", className)}
    />
  );
}
