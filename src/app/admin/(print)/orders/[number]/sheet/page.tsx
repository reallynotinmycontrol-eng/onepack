import QRCode from "qrcode";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { OrderItemRow } from "@/components/admin/order-items";
import { PrintButton } from "@/components/admin/print-button";
import { Logo } from "@/components/brand/logo";
import { t } from "@/content/strings";
import { countryName, formatDateTime, itemView } from "@/lib/admin/order-view";
import { orderDetail } from "@/lib/admin/orders";
import { requireAdmin } from "@/lib/admin/session";
import { db } from "@/lib/db";

type Props = PageProps<"/admin/orders/[number]/sheet">;

/** A4 job sheet that goes with the garments through printing and packing. */
export default function JobSheetPage({ params }: Props) {
  return (
    <Suspense>
      <Sheet params={params} />
    </Suspense>
  );
}

async function Sheet({ params }: Pick<Props, "params">) {
  await requireAdmin();
  const { number } = await params;
  const order = /^OP-\d{4}-[\w]+$/.test(number) ? await orderDetail(db, number) : null;
  if (!order) notFound();
  const copy = t.admin.orders;
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");
  const qr = await QRCode.toString(`${site}/admin/orders/${order.number}`, {
    type: "svg",
    margin: 0,
    width: 96,
  });
  const items = order.items.map((i) => itemView(i, order.number));
  const pieces = items.reduce((n, i) => n + i.quantity, 0);

  return (
    <article className="flex flex-col gap-4 text-sm">
      <style>{`@page { size: A4; margin: 12mm; } @media print { html, body { background: white; } }`}</style>
      <div className="flex items-start justify-between gap-4 border-b-2 border-black pb-3">
        <div className="flex flex-col gap-1">
          <Logo className="text-xl" />
          <h1 className="text-3xl font-bold">{copy.sheet.title(order.number)}</h1>
          <p>
            {copy.paidAt} {formatDateTime(order.paidAt)} ·{" "}
            {copy.pieces(
              pieces,
              items.filter((i) => i.custom).reduce((n, i) => n + i.quantity, 0),
            )}
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div
            role="img"
            aria-label={copy.sheet.qr}
            className="size-24"
            dangerouslySetInnerHTML={{ __html: qr }}
          />
          <PrintButton label={copy.sheet.print} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <section aria-labelledby="sheet-delivery">
          <h2 id="sheet-delivery" className="text-base font-bold uppercase">
            {copy.delivery}
          </h2>
          {order.fulfilment === "PICKUP" ? (
            <p className="mt-1 text-2xl font-bold">{copy.pickup.toUpperCase()}</p>
          ) : (
            <address className="mt-1 not-italic">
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
          <p className="mt-1">{order.shippingRateName}</p>
        </section>
        <section aria-labelledby="sheet-customer">
          <h2 id="sheet-customer" className="text-base font-bold uppercase">
            {copy.customer}
          </h2>
          <p className="mt-1">{order.name}</p>
          <p>{order.email}</p>
          {order.phone && <p>{order.phone}</p>}
        </section>
      </div>

      {(order.internalNote || order.lowDpiFlag) && (
        <section className="rounded border-2 border-black p-3">
          {order.lowDpiFlag && <p className="font-bold">⚠ {copy.lowDpi}</p>}
          {order.internalNote && <p className="whitespace-pre-line">{order.internalNote}</p>}
        </section>
      )}

      <section aria-labelledby="sheet-items">
        <h2 id="sheet-items" className="text-base font-bold uppercase">
          {copy.items}
        </h2>
        <ul className="divide-y divide-black/30 border-y border-black/30">
          {items.map((i) => (
            <OrderItemRow key={i.id} item={i} sheet />
          ))}
        </ul>
      </section>

      <ul className="mt-2 flex gap-8">
        {copy.sheet.checklist.map((c) => (
          <li key={c} className="flex items-center gap-2 text-base">
            <span aria-hidden="true" className="inline-block size-5 border-2 border-black" /> {c}: ________
          </li>
        ))}
      </ul>
    </article>
  );
}
