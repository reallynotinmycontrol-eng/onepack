import Link from "next/link";
import { CatalogueImg } from "@/components/catalogue/catalogue-img";
import { Price } from "@/components/ui/price";
import { t } from "@/content/strings";
import type { CatalogueImage } from "@/lib/catalogue/image";

export interface ProductCardProps {
  href: string;
  title: string;
  garmentName: string;
  /** Server-computed, VAT-inclusive. */
  priceRappen: number;
  priceFrom?: boolean;
  image?: CatalogueImage | null;
  otherGarmentCount?: number;
  priority?: boolean;
}

/** The whole card is one link; the title is the accessible name. */
export function ProductCard({
  href,
  title,
  garmentName,
  priceRappen,
  priceFrom,
  image,
  otherGarmentCount = 0,
  priority,
}: ProductCardProps) {
  return (
    <article className="group rounded-card bg-surface shadow-card hover:shadow-card-hover relative flex h-full flex-col overflow-hidden transition-shadow">
      <div className="bg-surface-muted relative aspect-square overflow-hidden">
        {image ? (
          <CatalogueImg
            image={image}
            priority={priority}
            sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
            className="transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="text-fg-muted flex h-full items-center justify-center p-4 text-center text-sm">
            {t.product.noImage}
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <h3 className="text-fg font-sans text-base font-semibold">
          <Link href={href} className="after:absolute after:inset-0">
            {title}
          </Link>
        </h3>
        <p className="text-fg-muted text-sm">
          {garmentName}
          {otherGarmentCount > 0 && <span> · {t.product.moreStyles(otherGarmentCount)}</span>}
        </p>
        <Price rappen={priceRappen} from={priceFrom} className="text-primary mt-auto pt-2" />
      </div>
    </article>
  );
}
