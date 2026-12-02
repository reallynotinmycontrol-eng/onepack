import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ProductGrid, ProductGridSkeleton } from "@/components/catalogue/product-grid";
import { JsonLd } from "@/components/seo/json-ld";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { t } from "@/content/strings";
import { getDesignCards, getThemes } from "@/lib/catalogue";
import { storeJsonLd, websiteJsonLd } from "@/lib/seo";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default function Home() {
  return (
    <>
      <JsonLd data={[storeJsonLd(), websiteJsonLd()]} />
      <Container className="py-16 sm:py-24">
        <div className="max-w-2xl">
          <h1 className="text-5xl leading-tight sm:text-6xl">{t.home.heroTitle}</h1>
          <p className="text-fg-muted mt-4 text-lg">{t.home.heroBody}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/studio" size="lg">
              {t.home.ctaStudio}
            </ButtonLink>
            <ButtonLink href="/shop" size="lg" variant="secondary">
              {t.home.ctaShop}
            </ButtonLink>
          </div>
        </div>
      </Container>

      <Container className="py-8">
        <section aria-labelledby="newest-heading">
          <div className="flex items-end justify-between gap-4">
            <h2 id="newest-heading" className="text-3xl">
              {t.homeSections.newest}
            </h2>
            <Link href="/shop" className="text-primary font-semibold underline-offset-4 hover:underline">
              {t.homeSections.viewAll} →
            </Link>
          </div>
          <div className="mt-6">
            <Suspense fallback={<ProductGridSkeleton count={4} />}>
              <NewestDesigns />
            </Suspense>
          </div>
        </section>
      </Container>

      <Suspense fallback={null}>
        <ThemeStrip />
      </Suspense>

      <Container className="py-16">
        <section className="rounded-card bg-primary text-primary-fg px-6 py-12 sm:px-12">
          <h2 className="text-primary-fg text-3xl">{t.homeSections.studioTitle}</h2>
          <p className="mt-3 max-w-xl opacity-90">{t.homeSections.studioBody}</p>
          <ButtonLink
            href="/studio"
            size="lg"
            className="bg-primary-fg text-primary hover:bg-primary-soft mt-8"
          >
            {t.home.ctaStudio}
          </ButtonLink>
        </section>
      </Container>
    </>
  );
}

async function NewestDesigns() {
  await connection(); // catalogue data is read at request time, never during the build
  const cards = (await getDesignCards("newest")).slice(0, 8);
  return <ProductGrid cards={cards} />;
}

async function ThemeStrip() {
  await connection();
  const themes = await getThemes();
  if (themes.length === 0) return null;
  return (
    <Container className="py-8">
      <section aria-labelledby="themes-heading">
        <h2 id="themes-heading" className="text-3xl">
          {t.homeSections.themes}
        </h2>
        <ul className="mt-6 flex flex-wrap gap-2">
          {themes.map((th) => (
            <li key={th.slug}>
              <Link
                href={`/themes/${th.slug}`}
                className="border-primary text-primary hover:bg-primary-soft inline-flex h-11 items-center rounded-full border-2 px-5 font-semibold"
              >
                {th.name}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </Container>
  );
}
