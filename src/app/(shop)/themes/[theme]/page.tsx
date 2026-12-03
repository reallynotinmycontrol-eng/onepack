import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Breadcrumbs } from "@/components/catalogue/breadcrumbs";
import { Pagination, SortLinks } from "@/components/catalogue/listing-controls";
import { ProductGrid, ProductGridSkeleton } from "@/components/catalogue/product-grid";
import { Container } from "@/components/ui/container";
import { t } from "@/content/strings";
import { getDesignCards, getTheme } from "@/lib/catalogue";
import { paginate, parseListingQuery } from "@/lib/catalogue/params";
import { pagedCanonical } from "@/lib/seo";

type Props = PageProps<"/themes/[theme]">;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { theme: slug } = await params;
  const theme = await getTheme(slug);
  if (!theme) return { title: t.catalogue.notFoundTitle, robots: { index: false } };
  return {
    title: `${theme.name} designs`,
    description:
      theme.description ?? `${theme.name} designs on T-shirts, hoodies and more. Printed in Zürich.`,
    alternates: {
      canonical: pagedCanonical(`/themes/${theme.slug}`, parseListingQuery(await searchParams).page),
    },
  };
}

export default function ThemePage({ params, searchParams }: Props) {
  return (
    <Container className="py-10">
      <Suspense fallback={<ProductGridSkeleton />}>
        <ThemeResults params={params} searchParams={searchParams} />
      </Suspense>
    </Container>
  );
}

async function ThemeResults({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ theme: slug }, raw] = await Promise.all([params, searchParams]);
  const query = parseListingQuery(raw);
  const theme = await getTheme(slug);
  if (!theme) notFound();
  const cards = await getDesignCards(query.sort, theme.slug);
  const { items, page, pageCount, total } = paginate(cards, query.page);
  const path = `/themes/${theme.slug}`;

  return (
    <>
      <Breadcrumbs
        items={[
          { href: "/", label: t.catalogue.home },
          { href: "/themes", label: t.catalogue.themesTitle },
          { label: theme.name },
        ]}
      />
      <h1 className="mt-4 text-4xl">{theme.name}</h1>
      {theme.description && <p className="text-fg-muted mt-2 max-w-2xl">{theme.description}</p>}
      <div className="border-border mt-8 flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <p className="text-fg-muted text-sm" role="status">
          {t.catalogue.results(total)}
        </p>
        <SortLinks path={path} current={query.sort} query={{}} />
      </div>
      <div className="mt-6">
        <ProductGrid cards={items} heading={t.catalogue.productsHeading} />
      </div>
      <Pagination path={path} page={page} pageCount={pageCount} query={{ sort: query.sort }} />
    </>
  );
}
