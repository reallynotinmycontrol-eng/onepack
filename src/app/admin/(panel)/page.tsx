import Link from "next/link";
import { Suspense } from "react";
import { OrderCard } from "@/components/admin/order-card";
import { Button } from "@/components/ui/button";
import { t } from "@/content/strings";
import { BOARD_STATUSES, boardOrders, closedOrders } from "@/lib/admin/orders";
import { requireAdmin } from "@/lib/admin/session";
import { db } from "@/lib/db";

type Props = PageProps<"/admin">;

export default function OrdersBoardPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<p className="text-fg-muted">{t.admin.loading}</p>}>
      <Board searchParams={searchParams} />
    </Suspense>
  );
}

async function Board({ searchParams }: Pick<Props, "searchParams">) {
  await requireAdmin();
  const copy = t.admin.orders;
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const closed = sp.view === "closed";
  const qs = (view?: string) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (view) p.set("view", view);
    const s = p.toString();
    return s ? `/admin?${s}` : "/admin";
  };
  const tab = "rounded-full px-4 py-2 text-sm font-semibold";

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl">{copy.title}</h1>
        <form role="search" action="/admin" className="flex items-end gap-2">
          {closed && <input type="hidden" name="view" value="closed" />}
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {copy.search}
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder={copy.searchPlaceholder}
              className="rounded-control border-border-strong bg-surface h-10 w-64 border px-3 font-normal"
            />
          </label>
          <Button type="submit" size="sm" variant="secondary">
            {copy.searchSubmit}
          </Button>
        </form>
      </div>

      <nav aria-label={copy.title} className="mt-6 flex gap-2">
        <Link
          href={qs()}
          aria-current={!closed ? "page" : undefined}
          className={`${tab} ${!closed ? "bg-primary text-primary-fg" : "text-primary hover:bg-primary-soft"}`}
        >
          {copy.open}
        </Link>
        <Link
          href={qs("closed")}
          aria-current={closed ? "page" : undefined}
          className={`${tab} ${closed ? "bg-primary text-primary-fg" : "text-primary hover:bg-primary-soft"}`}
        >
          {copy.closed}
        </Link>
      </nav>

      {closed ? <Closed q={q} /> : <Open q={q} />}
    </>
  );
}

async function Open({ q }: { q: string }) {
  const board = await boardOrders(db, q);
  const copy = t.admin.orders;
  return (
    <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {BOARD_STATUSES.map((status) => (
        <section
          key={status}
          aria-labelledby={`col-${status}`}
          className="rounded-card bg-surface-muted flex flex-col gap-3 p-3"
        >
          <h2 id={`col-${status}`} className="flex justify-between text-lg">
            {copy.columns[status]} <span className="text-fg-muted tabular-nums">{board[status].length}</span>
          </h2>
          {board[status].length === 0 ? (
            <p className="text-fg-muted text-sm">{copy.empty}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {board[status].map((o) => (
                <li key={o.id}>
                  <OrderCard order={o} />
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

async function Closed({ q }: { q: string }) {
  const orders = await closedOrders(db, q);
  const copy = t.admin.orders;
  if (orders.length === 0) return <p className="text-fg-muted mt-6">{copy.empty}</p>;
  return (
    <ul className="mt-6 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
      {orders.map((o) => (
        <li key={o.id} className="flex flex-col gap-1">
          <span className="text-fg-muted text-xs font-semibold uppercase">{copy.columns[o.status]}</span>
          <OrderCard order={o} />
        </li>
      ))}
    </ul>
  );
}
