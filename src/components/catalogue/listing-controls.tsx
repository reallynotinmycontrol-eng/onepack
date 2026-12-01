import Link from "next/link";
import { t } from "@/content/strings";
import { SORTS, type Sort } from "@/lib/catalogue/params";
import { cn } from "@/lib/cn";

/** Build a URL keeping the other query parameters. Page resets unless given. */
export function withQuery(path: string, query: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== "" && !(k === "page" && v === 1) && !(k === "sort" && v === "newest")) {
      params.set(k, String(v));
    }
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

const chip =
  "inline-flex h-9 items-center rounded-full border border-border-strong px-4 text-sm font-semibold text-primary hover:bg-primary-soft aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-fg";

/** Links rather than a form: works without JavaScript and every state has a URL. */
export function FilterChips({
  label,
  items,
}: {
  label: string;
  items: { href: string; label: string; current: boolean }[];
}) {
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-2">
        {items.map((i) => (
          <li key={i.href}>
            <Link href={i.href} aria-current={i.current ? "page" : undefined} className={chip}>
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function SortLinks({
  path,
  current,
  query,
}: {
  path: string;
  current: Sort;
  query: Record<string, string | undefined>;
}) {
  return (
    <nav aria-label={t.catalogue.sortBy} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="text-fg-muted">{t.catalogue.sortBy}:</span>
      {SORTS.map((s) => (
        <Link
          key={s}
          href={withQuery(path, { ...query, sort: s })}
          aria-current={s === current ? "true" : undefined}
          className={cn(
            "text-primary rounded py-1 font-semibold underline-offset-4 hover:underline",
            s === current && "underline decoration-2",
          )}
        >
          {t.catalogue.sorts[s]}
        </Link>
      ))}
    </nav>
  );
}

export function Pagination({
  path,
  page,
  pageCount,
  query,
}: {
  path: string;
  page: number;
  pageCount: number;
  query: Record<string, string | undefined>;
}) {
  if (pageCount <= 1) return null;
  const link = "rounded-full px-4 py-2 font-semibold text-primary hover:bg-primary-soft";
  return (
    <nav aria-label={t.catalogue.pagination} className="mt-10 flex items-center justify-center gap-4">
      {page > 1 ? (
        <Link href={withQuery(path, { ...query, page: page - 1 })} rel="prev" className={link}>
          ← {t.catalogue.previous}
        </Link>
      ) : (
        <span aria-hidden="true" className="w-24" />
      )}
      <span className="text-fg-muted text-sm" aria-current="page">
        {t.catalogue.pageOf(page, pageCount)}
      </span>
      {page < pageCount ? (
        <Link href={withQuery(path, { ...query, page: page + 1 })} rel="next" className={link}>
          {t.catalogue.next} →
        </Link>
      ) : (
        <span aria-hidden="true" className="w-24" />
      )}
    </nav>
  );
}
