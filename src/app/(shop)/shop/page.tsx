import type { Metadata } from "next";
import { Suspense } from "react";
import { Breadcrumbs } from "@/components/catalogue/breadcrumbs";
import { FilterChips, Pagination, SortLinks, withQuery } from "@/components/catalogue/listing-controls";
import { ProductGrid, ProductGridSkeleton } from "@/components/catalogue/product-grid";
import { Container } from "@/components/ui/container";
import { t } from "@/content/strings";
import { getDesignCards, getGarments, getThemes } from "@/lib/catalogue";
import { paginate, parseListingQuery } from "@/lib/catalogue/params";
import { pagedCanonical } from "@/lib/seo";

export async function generateMetadata({ searchParams }: PageProps<"/shop">): Promise<Metadata> {
  const { page } = parseListingQuery(await searchParams);
  return {
    title: t.catalogue.shopTitle,
    description: t.catalogue.shopIntro,
    alternates: { canonical: pagedCanonical("/shop", page) },
  };
}

export default function ShopPage({ searchParams }: PageProps<"/shop">) {
  return (
    <Container className="py-10">
      <Breadcrumbs items={[{ href: "/", label: t.catalogue.home }, { label: t.catalogue.shopTitle }]} />
      <h1 className="mt-4 text-4xl">{t.catalogue.shopTitle}</h1>
      <p className="text-fg-muted mt-2 max-w-2xl">{t.catalogue.shopIntro}</p>
      <Suspense fallback={<ProductGridSkeleton />}>
        <ShopResults searchParams={searchParams} />
      </Suspense>
    </Container>
  );
}

async function ShopResults({ searchParams }: { searchParams: PageProps<"/shop">["searchParams"] }) {
  const query = parseListingQuery(await searchParams);
  const [cards, themes, garments] = await Promise.all([
    getDesignCards(query.sort, query.theme),
    getThemes(),
    getGarments(),
  ]);
  const { items, page, pageCount, total } = paginate(cards, query.page);
  const keep = { sort: query.sort, theme: query.theme };

  return (
    <>
      <div className="mt-8 flex flex-col gap-4">
        <FilterChips
          label={t.catalogue.filterByStyle}
          items={[
            { href: withQuery("/shop", keep), label: t.catalogue.allStyles, current: true },
            ...garments.map((g) => ({ href: `/shop/${g.slug}`, label: g.name, current: false })),
          ]}
        />
        {themes.length > 1 && (
          <FilterChips
            label={t.catalogue.filterByTheme}
            items={[
              {
                href: withQuery("/shop", { sort: query.sort }),
                label: t.catalogue.allThemes,
                current: !query.theme,
              },
              ...themes.map((th) => ({
                href: withQuery("/shop", { sort: query.sort, theme: th.slug }),
                label: th.name,
                current: th.slug === query.theme,
              })),
            ]}
          />
        )}
        <div className="border-border flex flex-wrap items-center justify-between gap-2 border-t pt-4">
          <p className="text-fg-muted text-sm" role="status">
            {t.catalogue.results(total)}
          </p>
          <SortLinks path="/shop" current={query.sort} query={{ theme: query.theme }} />
        </div>
      </div>
      <div className="mt-6">
        <ProductGrid cards={items} heading={t.catalogue.productsHeading} />
      </div>
      <Pagination path="/shop" page={page} pageCount={pageCount} query={keep} />
    </>
  );
}
