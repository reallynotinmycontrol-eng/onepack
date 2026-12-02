import Link from "next/link";
import { Suspense } from "react";
import { Pager } from "@/components/admin/pager";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { t } from "@/content/strings";
import { DESIGN_FILTERS, listDesigns, type DesignFilter } from "@/lib/admin/catalogue";
import { requireAdmin } from "@/lib/admin/session";
import { db } from "@/lib/db";

type Props = PageProps<"/admin/designs">;

export default function DesignsPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<p className="text-fg-muted">{t.admin.loading}</p>}>
      <Designs searchParams={searchParams} />
    </Suspense>
  );
}

const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 100) : "");
const select = "h-10 rounded-control border border-border-strong bg-surface px-3 font-normal";

async function Designs({ searchParams }: Pick<Props, "searchParams">) {
  await requireAdmin();
  const copy = t.admin.designs;
  const sp = await searchParams;
  const q = str(sp.q);
  const theme = str(sp.theme);
  const filter = (DESIGN_FILTERS as readonly string[]).includes(str(sp.filter))
    ? (str(sp.filter) as DesignFilter)
    : "all";
  const page = Number(str(sp.page)) || 1;
  const [result, themes] = await Promise.all([
    listDesigns(db, { q, theme, filter, page }),
    db.theme.findMany({ orderBy: { name: "asc" }, select: { slug: true, name: true } }),
  ]);

  return (
    <>
      <h1 className="text-3xl">{copy.title}</h1>
      <form
        role="search"
        aria-label={copy.search}
        action="/admin/designs"
        className="mt-4 flex flex-wrap items-end gap-3"
      >
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {copy.search}
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder={copy.searchPlaceholder}
            className={`${select} w-64`}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {copy.theme}
          <select name="theme" defaultValue={theme} className={select}>
            <option value="">{copy.allThemes}</option>
            {themes.map((th) => (
              <option key={th.slug} value={th.slug}>
                {th.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {copy.show}
          <select name="filter" defaultValue={filter} className={select}>
            {DESIGN_FILTERS.map((f) => (
              <option key={f} value={f}>
                {copy.filters[f]}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" size="sm" variant="secondary">
          {copy.apply}
        </Button>
      </form>

      {result.rows.length === 0 ? (
        <p className="text-fg-muted mt-6">{copy.none}</p>
      ) : (
        <table className="mt-6 w-full border-collapse text-sm">
          <thead>
            <tr className="border-border border-b text-left">
              <th scope="col" className="py-2 pr-3">
                {copy.number}
              </th>
              <th scope="col" className="py-2 pr-3">
                {copy.design}
              </th>
              <th scope="col" className="hidden py-2 pr-3 md:table-cell">
                {copy.theme}
              </th>
              <th scope="col" className="hidden py-2 pr-3 sm:table-cell">
                {copy.listings}
              </th>
              <th scope="col" className="py-2">
                {copy.status}
              </th>
            </tr>
          </thead>
          <tbody>
            {result.rows.map((d) => (
              <tr key={d.id} className="border-border border-b">
                <td className="py-2 pr-3 tabular-nums">{d.number}</td>
                <td className="py-2 pr-3">
                  <div className="flex items-center gap-3">
                    {d.previewUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={d.previewUrl}
                        alt=""
                        loading="lazy"
                        className="bg-surface-muted size-10 rounded object-cover"
                      />
                    ) : (
                      <span className="bg-surface-muted size-10 rounded" />
                    )}
                    <Link
                      href={`/admin/designs/${d.id}`}
                      className="text-primary font-semibold underline-offset-2 hover:underline"
                    >
                      {d.title}
                    </Link>
                  </div>
                </td>
                <td className="hidden py-2 pr-3 md:table-cell">{d.theme?.name}</td>
                <td className="hidden py-2 pr-3 tabular-nums sm:table-cell">{d._count.listings}</td>
                <td className="py-2">
                  <span className="flex flex-wrap gap-1">
                    {!d.active ? (
                      <Badge>{copy.inactive}</Badge>
                    ) : d.hiddenForLicensing ? (
                      <Badge tone="warning">{copy.hiddenLicensing}</Badge>
                    ) : (
                      <Badge tone="success">{copy.visible}</Badge>
                    )}
                    {!d.artworkUrl && <Badge>{copy.noArtwork}</Badge>}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Pager
        base="/admin/designs"
        params={{ q, theme, filter: filter === "all" ? "" : filter }}
        {...result}
      />
    </>
  );
}
