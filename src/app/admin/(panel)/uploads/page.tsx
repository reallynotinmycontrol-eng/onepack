import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { t } from "@/content/strings";
import { listUploadsForReview } from "@/lib/admin/catalogue";
import { reviewUploadAction } from "@/lib/admin/catalogue-actions";
import { formatDateTime } from "@/lib/admin/order-view";
import { requireAdmin } from "@/lib/admin/session";
import { db } from "@/lib/db";
import { rateDpi } from "@/lib/dpi";
import { getStorage } from "@/lib/storage";

type Props = PageProps<"/admin/uploads">;

export default function UploadsPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<p className="text-fg-muted">{t.admin.loading}</p>}>
      <Uploads searchParams={searchParams} />
    </Suspense>
  );
}

async function Uploads({ searchParams }: Pick<Props, "searchParams">) {
  await requireAdmin();
  const copy = t.admin.uploads;
  const reviewed = (await searchParams).view === "reviewed";
  const uploads = await listUploadsForReview(db, { reviewed });
  const storage = getStorage();
  const tab = "rounded-full px-4 py-2 text-sm font-semibold";
  const on = "bg-primary text-primary-fg";
  const off = "text-primary hover:bg-primary-soft";

  return (
    <>
      <h1 className="text-3xl">{copy.title}</h1>
      <p className="text-fg-muted mt-2 max-w-3xl">{copy.intro}</p>
      <nav aria-label={copy.title} className="mt-4 flex gap-2">
        <Link
          href="/admin/uploads"
          aria-current={!reviewed ? "page" : undefined}
          className={`${tab} ${!reviewed ? on : off}`}
        >
          {copy.toReview}
        </Link>
        <Link
          href="/admin/uploads?view=reviewed"
          aria-current={reviewed ? "page" : undefined}
          className={`${tab} ${reviewed ? on : off}`}
        >
          {copy.reviewed}
        </Link>
      </nav>

      {uploads.length === 0 ? (
        <p className="text-fg-muted mt-6">{copy.none}</p>
      ) : (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {uploads.map((u) => {
            const src = storage.publicUrl(u.r2Key);
            const orders = [
              ...new Set(u.customisations.flatMap((c) => c.orderItems.map((i) => i.order.number))),
            ];
            const minDpi = u.customisations.map((c) => c.minDpi).find((d) => d !== null) ?? null;
            return (
              <li key={u.id} className="rounded-card border-border bg-surface flex flex-col gap-2 border p-3">
                <a href={src} target="_blank" rel="noreferrer" aria-label={copy.open(u.originalName)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={src}
                    alt={u.originalName}
                    loading="lazy"
                    className="rounded-control aspect-square w-full bg-[repeating-conic-gradient(#ddd_0_25%,#fff_0_50%)] bg-[length:16px_16px] object-contain"
                  />
                </a>
                <p className="text-sm font-semibold break-all">{u.originalName}</p>
                <p className="text-fg-muted text-xs">
                  {copy.size(u.widthPx, u.heightPx)} · {formatDateTime(u.createdAt)}
                </p>
                <p className="flex flex-wrap gap-1">
                  {minDpi !== null && (
                    <Badge
                      tone={
                        rateDpi(minDpi) === "good"
                          ? "success"
                          : rateDpi(minDpi) === "warning"
                            ? "warning"
                            : "danger"
                      }
                    >
                      {minDpi} DPI
                    </Badge>
                  )}
                  {orders.map((n) => (
                    <Link
                      key={n}
                      href={`/admin/orders/${n}`}
                      className="text-primary text-xs font-semibold underline"
                    >
                      {copy.order(n)}
                    </Link>
                  ))}
                </p>
                {u.reviewedAt ? (
                  <p className="text-xs">
                    {copy.reviewedAt(formatDateTime(u.reviewedAt))}
                    {u.reviewNote && `: ${u.reviewNote}`}
                  </p>
                ) : (
                  <form action={reviewUploadAction} className="flex flex-col gap-2">
                    <input type="hidden" name="uploadId" value={u.id} />
                    <label className="flex flex-col gap-1 text-xs font-semibold">
                      {copy.note}
                      <input
                        name="note"
                        maxLength={500}
                        className="rounded-control border-border-strong bg-surface h-9 border px-2 font-normal"
                      />
                    </label>
                    <Button
                      type="submit"
                      size="sm"
                      variant="secondary"
                      aria-label={copy.markReviewed(u.originalName)}
                    >
                      {copy.reviewed}
                    </Button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
