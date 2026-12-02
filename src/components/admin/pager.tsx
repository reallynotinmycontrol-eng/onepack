import Link from "next/link";
import { t } from "@/content/strings";

/** Previous / next links that keep the other query parameters. */
export function Pager({
  base,
  params,
  page,
  pages,
  total,
}: {
  base: string;
  params: Record<string, string>;
  page: number;
  pages: number;
  total: number;
}) {
  const href = (p: number) => {
    const q = new URLSearchParams({ ...params, ...(p > 1 ? { page: String(p) } : {}) });
    for (const [k, v] of [...q.entries()]) if (!v) q.delete(k);
    const s = q.toString();
    return s ? `${base}?${s}` : base;
  };
  const link = "rounded-full px-3 py-1 font-semibold text-primary hover:bg-primary-soft";
  return (
    <nav aria-label={t.admin.pager.label} className="mt-4 flex items-center gap-3 text-sm">
      {page > 1 && (
        <Link href={href(page - 1)} className={link}>
          ← {t.admin.pager.prev}
        </Link>
      )}
      <span className="text-fg-muted">{t.admin.pager.status(page, pages, total)}</span>
      {page < pages && (
        <Link href={href(page + 1)} className={link}>
          {t.admin.pager.next} →
        </Link>
      )}
    </nav>
  );
}
