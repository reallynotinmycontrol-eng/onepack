import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Breadcrumbs } from "@/components/catalogue/breadcrumbs";
import { ProductView } from "@/components/catalogue/product-view";
import { JsonLd } from "@/components/seo/json-ld";
import { Container } from "@/components/ui/container";
import { t } from "@/content/strings";
import { getListing, getShippingFrom } from "@/lib/catalogue";
import { formatChf } from "@/lib/money";
import { productJsonLd } from "@/lib/seo";

type Props = PageProps<"/p/[garment]/[design]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { garment, design } = await params;
  const listing = await getListing(garment, design);
  if (!listing) return { title: t.catalogue.notFoundTitle, robots: { index: false } };
  const image = listing.images[0];
  return {
    title: listing.seoTitle,
    description: listing.seoDescription,
    alternates: { canonical: listing.href },
    openGraph: {
      title: listing.seoTitle,
      description: listing.seoDescription,
      url: listing.href,
      type: "website",
      images: image ? [{ url: image.src, alt: image.alt }] : undefined,
    },
  };
}

export default function ProductPage({ params }: Props) {
  return (
    <Container className="py-10">
      <Suspense fallback={<ProductSkeleton />}>
        <Product params={params} />
      </Suspense>
    </Container>
  );
}

async function Product({ params }: Pick<Props, "params">) {
  const { garment, design } = await params;
  const [listing, shippingFrom] = await Promise.all([getListing(garment, design), getShippingFrom()]);
  if (!listing) notFound();

  return (
    <>
      <JsonLd data={productJsonLd(listing)} />
      <Breadcrumbs
        items={[
          { href: "/", label: t.catalogue.home },
          { href: "/shop", label: t.catalogue.shopTitle },
          { href: `/shop/${listing.garment.slug}`, label: listing.garment.name },
          { label: listing.design.title },
        ]}
      />
      <div className="mt-6">
        <ProductView
          listingId={listing.listingId}
          title={`${listing.design.title} ${listing.garment.name}`}
          colours={listing.colours}
          sizes={listing.sizes}
          variants={listing.variants}
          price={listing.price}
          images={listing.images}
        />
      </div>

      <div className="mt-12 grid gap-10 md:grid-cols-2">
        <section aria-labelledby="details-heading">
          <h2 id="details-heading" className="text-2xl">
            {t.product.details}
          </h2>
          {listing.description && <p className="mt-3 max-w-prose">{listing.description}</p>}
          <ul className="text-fg-muted mt-4 flex flex-col gap-1 text-sm">
            <li>{t.product.printedInZurich}</li>
            {shippingFrom !== null && <li>{t.product.shippingFrom(formatChf(shippingFrom))}</li>}
            <li>{t.product.pickup}</li>
            <li>{t.product.designNumber(listing.design.number)}</li>
            {listing.theme && (
              <li>
                <Link
                  href={`/themes/${listing.theme.slug}`}
                  className="text-primary font-semibold underline-offset-4 hover:underline"
                >
                  {listing.theme.name}
                </Link>
              </li>
            )}
          </ul>
        </section>

        {listing.otherGarments.length > 0 && (
          <section aria-labelledby="also-heading">
            <h2 id="also-heading" className="text-2xl">
              {t.product.alsoAvailable}
            </h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {listing.otherGarments.map((g) => (
                <li key={g.slug}>
                  <Link
                    href={g.href}
                    className="border-border-strong text-primary hover:bg-primary-soft inline-flex h-10 items-center rounded-full border px-4 font-semibold"
                  >
                    {g.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}

function ProductSkeleton() {
  return (
    <div aria-busy="true" className="mt-6 grid gap-8 md:grid-cols-2">
      <p className="sr-only">{t.catalogue.loading}</p>
      <div aria-hidden="true" className="rounded-card bg-surface-muted aspect-square animate-pulse" />
      <div aria-hidden="true" className="space-y-4">
        <div className="bg-surface-muted h-10 w-3/4 rounded" />
        <div className="bg-surface-muted h-8 w-1/3 rounded" />
      </div>
    </div>
  );
}
