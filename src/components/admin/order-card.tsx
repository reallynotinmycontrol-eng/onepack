import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { t } from "@/content/strings";
import type { OrderCard as Card } from "@/lib/admin/orders";
import { countryName, formatDateTime } from "@/lib/admin/order-view";
import { formatChf } from "@/lib/money";

export function OrderCard({ order }: { order: Card }) {
  const copy = t.admin.orders;
  return (
    <article className="rounded-card border-border bg-surface border p-3 shadow-sm">
      <h3 className="flex items-baseline justify-between gap-2 text-base">
        <Link
          href={`/admin/orders/${order.number}`}
          className="text-primary font-semibold underline-offset-2 hover:underline"
        >
          {order.number}
        </Link>
        <span className="text-sm tabular-nums">{formatChf(order.totalRappen)}</span>
      </h3>
      <p className="text-sm">{order.name}</p>
      <p className="text-fg-muted text-xs">
        {copy.paidAt} {formatDateTime(order.paidAt)} · {copy.pieces(order.pieces, order.customPieces)}
      </p>
      <p className="mt-2 flex flex-wrap gap-1">
        <Badge tone={order.fulfilment === "PICKUP" ? "brand" : "neutral"}>
          {order.fulfilment === "PICKUP" ? copy.pickup : countryName(order.shipCountry)}
        </Badge>
        {order.lowDpiFlag && <Badge tone="warning">{copy.lowDpi}</Badge>}
        {order.printFilesFailed && <Badge tone="danger">{copy.printFailed}</Badge>}
        {order.hasNote && <Badge>{copy.note}</Badge>}
      </p>
    </article>
  );
}
