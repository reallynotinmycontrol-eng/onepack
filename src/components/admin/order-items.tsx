import { Badge } from "@/components/ui/badge";
import { t } from "@/content/strings";
import type { ItemView } from "@/lib/admin/order-view";
import { retryPrintFileAction } from "@/lib/admin/order-actions";
import { formatChf } from "@/lib/money";

const sideName = (s: "FRONT" | "BACK" | null) =>
  s === "BACK" ? t.admin.orders.backSide : s === "FRONT" ? t.admin.orders.front : "";

/** One order line with its pictures and print files (order page and job sheet). */
export function OrderItemRow({ item, sheet = false }: { item: ItemView; sheet?: boolean }) {
  const copy = t.admin.orders;
  return (
    <li className="flex break-inside-avoid gap-4 py-4">
      <div className="flex shrink-0 gap-2">
        {item.images.length === 0 && <div className="rounded-control bg-surface-muted size-24" />}
        {item.images.map((img) => (
          <figure key={img.src} className="flex flex-col items-center gap-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={img.src}
              alt={`${item.title || copy.custom}, ${item.garmentName} ${item.colourName}${img.side ? `, ${sideName(img.side).toLowerCase()}` : ""}`}
              className={`${sheet ? "size-36" : "size-24"} rounded-control border-border border bg-white object-contain`}
            />
            {img.side && <figcaption className="text-fg-muted text-xs">{sideName(img.side)}</figcaption>}
          </figure>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="font-semibold">
          {item.custom ? copy.custom : item.title}{" "}
          {item.lowDpi && <Badge tone="warning">{copy.lowDpi}</Badge>}
        </p>
        <p className={sheet ? "text-lg" : ""}>
          <strong>{item.quantity} ×</strong> {item.garmentName} · {item.colourName} ·{" "}
          <strong>{item.sizeCode}</strong>
        </p>
        <p className="text-fg-muted text-xs">
          {copy.sku} {item.sku}
          {item.minDpi !== null && ` · ${copy.minDpi(item.minDpi)}`}
        </p>
        {item.printFiles.length > 0 && (
          <ul className="mt-1 flex flex-wrap gap-2 text-sm">
            {item.printFiles.map((f) => (
              <li key={f.side} className="flex items-center gap-2">
                <span>
                  {copy.printFile} ({sideName(f.side).toLowerCase()}):
                </span>
                {f.url && !sheet ? (
                  <a href={f.url} className="text-primary font-semibold underline">
                    {copy.download(sideName(f.side))}
                  </a>
                ) : (
                  <Badge
                    tone={f.status === "FAILED" ? "danger" : f.status === "DONE" ? "success" : "neutral"}
                  >
                    {copy.printFileStatus[f.status]}
                  </Badge>
                )}
                {f.error && !sheet && <span className="text-danger text-xs">{f.error}</span>}
                {f.status === "FAILED" && !sheet && (
                  <form action={retryPrintFileAction}>
                    <input type="hidden" name="sideId" value={f.sideId} />
                    <button type="submit" className="text-primary text-sm font-semibold underline">
                      {copy.retry(sideName(f.side))}
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
        {!item.custom &&
          !sheet &&
          (item.artworkUrl ? (
            <a href={item.artworkUrl} download className="text-primary text-sm font-semibold underline">
              {copy.artwork}
            </a>
          ) : (
            <p className="text-fg-muted text-xs">{copy.artworkMissing}</p>
          ))}
      </div>
      {!sheet && <p className="tabular-nums">{formatChf(item.lineTotalRappen)}</p>}
    </li>
  );
}
