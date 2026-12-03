import { ProductCard } from "@/components/product-card";
import { t } from "@/content/strings";
import type { ProductCardData } from "@/lib/catalogue/queries";

export function ProductGrid({
  cards,
  priorityCount = 4,
  heading,
}: {
  cards: ProductCardData[];
  priorityCount?: number;
  /** For screen readers, on pages with no section heading above the grid (cards are h3). */
  heading?: string;
}) {
  if (cards.length === 0) return <p className="text-fg-muted py-12">{t.catalogue.empty}</p>;
  return (
    <>
      {heading && <h2 className="sr-only">{heading}</h2>}
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {cards.map((c, i) => (
          <li key={c.href}>
            <ProductCard {...c} priority={i < priorityCount} />
          </li>
        ))}
      </ul>
    </>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div aria-busy="true">
      <p className="sr-only">{t.catalogue.loading}</p>
      <ul aria-hidden="true" className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: count }, (_, i) => (
          <li key={i} className="rounded-card bg-surface shadow-card overflow-hidden">
            <div className="bg-surface-muted aspect-square animate-pulse" />
            <div className="space-y-2 p-4">
              <div className="bg-surface-muted h-4 w-3/4 rounded" />
              <div className="bg-surface-muted h-3 w-1/2 rounded" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
