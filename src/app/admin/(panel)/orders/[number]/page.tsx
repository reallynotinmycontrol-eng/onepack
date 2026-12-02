import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NoteForm, StatusActions } from "@/components/admin/order-forms";
import { OrderItemRow } from "@/components/admin/order-items";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { t } from "@/content/strings";
import { countryName, formatDateTime, itemView } from "@/lib/admin/order-view";
import { nextStatuses, orderDetail } from "@/lib/admin/orders";
import { requireAdmin } from "@/lib/admin/session";
import { db } from "@/lib/db";
import { formatChf } from "@/lib/money";

type Props = PageProps<"/admin/orders/[number]">;

export default function AdminOrderPage({ params }: Props) {
  return (
    <Suspense fallback={<p className="text-fg-muted">{t.admin.loading}</p>}>
      <Detail params={params} />
    </Suspense>
  );
}

async function Detail({ params }: Pick<Props, "params">) {
  const admin = await requireAdmin();
  const { number } = await params;
  const order = /^OP-\d{4}-[\w]+$/.test(number) ? await orderDetail(db, number) : null;
  if (!order) notFound();
  const copy = t.admin.orders;
  const items = order.items.map((i) => itemView(i, order.number));
  const next = nextStatuses(order.status, order.fulfilment, admin.role);

  return (
    <>
      <p>
        <Link href="/admin" className="text-primary text-sm font-semibold underline">
          ← {copy.back}
        </Link>
      </p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
        <h1 className="flex flex-wrap items-center gap-3 text-3xl">
          {order.number}
          <Badge
            tone={order.status === "CANCELLED" || order.status === "REFUNDED" ? "danger" : "brand"}
            className="text-sm"
          >
            {copy.columns[order.status]}
          </Badge>
          {order.lowDpiFlag && <Badge tone="warning">{copy.lowDpi}</Badge>}
        </h1>
        <ButtonLink
          href={`/admin/orders/${order.number}/sheet`}
          variant="secondary"
          size="sm"
          target="_blank"
        >
          {copy.jobSheet}
        </ButtonLink>
      </div>
      <p className="text-fg-muted text-sm">
        {copy.paidAt} {formatDateTime(order.paidAt)}
      </p>

      <div className="mt-6 grid gap-8 lg:grid-cols-[2fr_1fr]">
        <div className="flex flex-col gap-8">
          <section aria-labelledby="items-h">
            <h2 id="items-h" className="text-2xl">
              {copy.items}
            </h2>
            <ul className="divide-border border-border divide-y border-y">
              {items.map((i) => (
                <OrderItemRow key={i.id} item={i} />
              ))}
            </ul>
            <dl className="mt-3 flex flex-col gap-1 text-sm">
              <div className="flex justify-between">
                <dt>{t.cart.subtotal}</dt>
                <dd className="tabular-nums">{formatChf(order.subtotalRappen)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>
                  {t.cart.shipping} ({order.shippingRateName})
                </dt>
                <dd className="tabular-nums">{formatChf(order.shippingRappen)}</dd>
              </div>
              <div className="flex justify-between text-base font-semibold">
                <dt>{t.cart.total}</dt>
                <dd className="tabular-nums">{formatChf(order.totalRappen)}</dd>
              </div>
              {order.vatRegistered && (
                <div className="text-fg-muted flex justify-between">
                  <dt>VAT {(order.vatRateBasisPoints / 100).toFixed(1)}%</dt>
                  <dd className="tabular-nums">{formatChf(order.vatRappen)}</dd>
                </div>
              )}
            </dl>
          </section>

          <section aria-labelledby="history-h">
            <h2 id="history-h" className="text-2xl">
              {copy.history}
            </h2>
            <ol className="mt-2 flex flex-col gap-1 text-sm">
              <li>
                {formatDateTime(order.paidAt)}: {copy.orderPlaced}
              </li>
              {order.history.map((h, n) => {
                const data = (h.data ?? {}) as { to?: string; trackingNumber?: string };
                return (
                  <li key={n}>
                    {formatDateTime(h.createdAt)}:{" "}
                    {h.action === "order.status_changed"
                      ? copy.changedTo(copy.columns[data.to ?? ""] ?? "")
                      : copy.noteChanged}
                    {data.trackingNumber && ` (${data.trackingNumber})`}
                    {h.actor && <span className="text-fg-muted"> {copy.by(h.actor.name)}</span>}
                  </li>
                );
              })}
            </ol>
            <h3 className="mt-4 text-lg">{copy.emails}</h3>
            {order.emails.length === 0 ? (
              <p className="text-fg-muted text-sm">{copy.noEmails}</p>
            ) : (
              <ul className="mt-1 text-sm">
                {order.emails.map((e) => (
                  <li key={e.kind}>
                    {formatDateTime(e.sentAt)}: {e.kind}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="flex flex-col gap-8">
          <section aria-labelledby="actions-h">
            <h2 id="actions-h" className="text-2xl">
              {copy.actions}
            </h2>
            <div className="mt-2">
              <StatusActions
                orderId={order.id}
                status={order.status}
                next={next}
                trackingNumber={order.trackingNumber}
              />
            </div>
          </section>

          <section aria-labelledby="customer-h">
            <h2 id="customer-h" className="text-2xl">
              {copy.customer}
            </h2>
            <p className="mt-2">{order.name}</p>
            <p>
              <a href={`mailto:${order.email}`} className="text-primary underline">
                {order.email}
              </a>
            </p>
            {order.phone && <p>{order.phone}</p>}
          </section>

          <section aria-labelledby="delivery-h">
            <h2 id="delivery-h" className="text-2xl">
              {copy.delivery}
            </h2>
            {order.fulfilment === "PICKUP" ? (
              <p className="mt-2">{copy.pickupAtShop}</p>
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
                {countryName(order.shipCountry)}
              </address>
            )}
            <p className="text-fg-muted mt-1 text-sm">{order.shippingRateName}</p>
            {order.trackingNumber && (
              <p className="mt-1 text-sm">
                {copy.tracking}: {order.trackingNumber}
              </p>
            )}
          </section>

          <NoteForm orderId={order.id} note={order.internalNote} />
        </div>
      </div>
    </>
  );
}
