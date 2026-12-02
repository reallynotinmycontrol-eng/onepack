import { timingSafeEqual } from "node:crypto";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Container } from "@/components/ui/container";
import { t } from "@/content/strings";
import { db } from "@/lib/db";
import { formatChf } from "@/lib/money";

export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false } };

type Props = PageProps<"/order/[number]">;

export default function OrderPage({ params, searchParams }: Props) {
  return (
    <Container className="py-10">
      <Suspense fallback={<p className="text-fg-muted">{t.catalogue.loading}</p>}>
        <Order params={params} searchParams={searchParams} />
      </Suspense>
    </Container>
  );
}

function keyMatches(given: unknown, expected: string): boolean {
  if (typeof given !== "string" || given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

async function Order({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ number }, query] = await Promise.all([params, searchParams]);
  if (!/^OP-\d{4}-\d{5,}$/.test(number)) notFound();
  const order = await db.order.findUnique({
    where: { number },
    include: { items: { orderBy: { id: "asc" } } },
  });
  // Without the secret key the order "doesn't exist": numbers are sequential and guessable.
  if (!order || !keyMatches(query.key, order.viewToken)) notFound();

  const country = order.shipCountry
    ? new Intl.DisplayNames(["en"], { type: "region" }).of(order.shipCountry)
    : null;
  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl">{t.order.title(order.number)}</h1>
      <p className="mt-2">{t.order.placed}</p>
      <p className="text-fg-muted mt-1 text-sm">{t.order.keepLink}</p>

      <p className="mt-6 flex items-center gap-2">
        <span className="font-semibold">{t.order.status}:</span>
        <Badge tone={order.status === "CANCELLED" || order.status === "REFUNDED" ? "danger" : "brand"}>
          {t.order.statuses[order.status]}
        </Badge>
      </p>
      {order.trackingNumber && <p className="mt-1 text-sm">{t.order.tracking(order.trackingNumber)}</p>}

      <section aria-labelledby="items-heading" className="mt-8">
        <h2 id="items-heading" className="text-2xl">
          {t.order.items}
        </h2>
        <ul className="divide-border border-border mt-3 divide-y border-y">
          {order.items.map((i) => (
            <li key={i.id} className="flex justify-between gap-4 py-3">
              <div>
                <p className="font-semibold">{i.designTitle ?? t.order.yourDesign}</p>
                <p className="text-fg-muted text-sm">
                  {i.garmentName} · {i.colourName} · {i.sizeCode} · {i.quantity} ×{" "}
                  {formatChf(i.unitPriceRappen + i.secondSideSurchargeRappen)}
                </p>
              </div>
              <p className="tabular-nums">{formatChf(i.lineTotalRappen)}</p>
            </li>
          ))}
        </ul>
        <dl className="mt-3 flex flex-col gap-1">
          <div className="flex justify-between">
            <dt>{t.cart.subtotal}</dt>
            <dd className="tabular-nums">{formatChf(order.subtotalRappen)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>
              {t.cart.shipping} <span className="text-fg-muted text-sm">({order.shippingRateName})</span>
            </dt>
            <dd className="tabular-nums">
              {order.shippingRappen === 0 ? t.cart.free : formatChf(order.shippingRappen)}
            </dd>
          </div>
          <div className="border-border flex justify-between border-t pt-2 text-lg font-semibold">
            <dt>{t.cart.total}</dt>
            <dd className="text-primary tabular-nums">{formatChf(order.totalRappen)}</dd>
          </div>
        </dl>
        <p className="text-fg-muted mt-1 text-sm">
          {order.vatRegistered
            ? t.cart.vatIncluded(
                `${(order.vatRateBasisPoints / 100).toFixed(1)}%`,
                formatChf(order.vatRappen),
              )
            : t.cart.pricesInclVat}
        </p>
      </section>

      <section aria-labelledby="delivery-heading" className="mt-8">
        <h2 id="delivery-heading" className="text-2xl">
          {t.order.delivery}
        </h2>
        {order.fulfilment === "PICKUP" ? (
          <p className="mt-2">{t.order.pickupAt}</p>
        ) : (
          <address className="mt-2 not-italic">
            {order.name}
            <br />
            {order.shipLine1}
            {order.shipLine2 && (
              <>
                <br />
                {order.shipLine2}
              </>
            )}
            <br />
            {order.shipPostalCode} {order.shipCity}
            <br />
            {country}
          </address>
        )}
      </section>
    </div>
  );
}
