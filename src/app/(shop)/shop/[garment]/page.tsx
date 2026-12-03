import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Breadcrumbs } from "@/components/catalogue/breadcrumbs";
import { FilterChips, Pagination, SortLinks } from "@/components/catalogue/listing-controls";
import { ProductGrid, ProductGridSkeleton } from "@/components/catalogue/product-grid";
import { Container } from "@/components/ui/container";
import { t } from "@/content/strings";
import { getGarment, getGarmentCards, getGarments } from "@/lib/catalogue";
import { paginate, parseListingQuery } from "@/lib/catalogue/params";
import { pagedCanonical } from "@/lib/seo";

type Props = PageProps<"/shop/[garment]">;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { garment: slug } = await params;
  const garment = await getGarment(slug);
  if (!garment) return { title: t.catalogue.notFoundTitle, robots: { index: false } };
  return {
    title: garment.name,
    description: t.catalogue.garmentIntro(garment.name),
    alternates: {
      canonical: pagedCanonical(`/shop/${garment.slug}`, parseListingQuery(await searchParams).page),
    },
  };
}

export default function GarmentPage({ params, searchParams }: Props) {
  return (
    <Container className="py-10">
      <Suspense fallback={<ProductGridSkeleton />}>
        <GarmentResults params={params} searchParams={searchParams} />
      </Suspense>
    </Container>
  );
}

async function GarmentResults({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ garment: slug }, raw] = await Promise.all([params, searchParams]);
  const query = parseListingQuery(raw);
  const garment = await getGarment(slug);
  if (!garment) notFound();
  const [cards, garments] = await Promise.all([getGarmentCards(garment.slug, query.sort), getGarments()]);
  const { items, page, pageCount, total } = paginate(cards, query.page);
  const path = `/shop/${garment.slug}`;

  return (
    <>
      <Breadcrumbs
        items={[
          { href: "/", label: t.catalogue.home },
          { href: "/shop", label: t.catalogue.shopTitle },
          { label: garment.name },
        ]}
      />
      <h1 className="mt-4 text-4xl">{garment.name}</h1>
      <p className="text-fg-muted mt-2 max-w-2xl">{t.catalogue.garmentIntro(garment.name)}</p>
      <div className="mt-8 flex flex-col gap-4">
        <FilterChips
          label={t.catalogue.filterByStyle}
          items={[
            { href: "/shop", label: t.catalogue.allStyles, current: false },
            ...garments.map((g) => ({
              href: `/shop/${g.slug}`,
              label: g.name,
              current: g.slug === garment.slug,
            })),
          ]}
        />
        <div className="border-border flex flex-wrap items-center justify-between gap-2 border-t pt-4">
          <p className="text-fg-muted text-sm" role="status">
            {t.catalogue.results(total)}
          </p>
          <SortLinks path={path} current={query.sort} query={{}} />
        </div>
      </div>
      <div className="mt-6">
        <ProductGrid cards={items} heading={t.catalogue.productsHeading} />
      </div>
      <Pagination path={path} page={page} pageCount={pageCount} query={{ sort: query.sort }} />
    </>
  );
}
