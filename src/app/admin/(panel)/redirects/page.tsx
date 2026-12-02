import { Suspense } from "react";
import { ActionForm, AdminInput } from "@/components/admin/action-form";
import { Pager } from "@/components/admin/pager";
import { Button } from "@/components/ui/button";
import { t } from "@/content/strings";
import { listMisses, listRedirects } from "@/lib/admin/catalogue";
import { deleteRedirectAction, dismissMissAction, saveRedirectAction } from "@/lib/admin/catalogue-actions";
import { formatDateTime } from "@/lib/admin/order-view";
import { requireAdmin } from "@/lib/admin/session";
import { db } from "@/lib/db";

type Props = PageProps<"/admin/redirects">;

export default function RedirectsPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<p className="text-fg-muted">{t.admin.loading}</p>}>
      <Redirects searchParams={searchParams} />
    </Suspense>
  );
}

const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 200) : "");
const field = "h-10 rounded-control border border-border-strong bg-surface px-3 font-normal";

async function Redirects({ searchParams }: Pick<Props, "searchParams">) {
  await requireAdmin(["OWNER"]);
  const copy = t.admin.redirects;
  const sp = await searchParams;
  const q = str(sp.q);
  const source = str(sp.source);
  const [result, misses] = await Promise.all([
    listRedirects(db, { q, source, page: Number(str(sp.page)) || 1 }),
    listMisses(db),
  ]);

  return (
    <>
      <h1 className="text-3xl">{copy.title}</h1>
      <p className="text-fg-muted mt-2">{copy.intro}</p>

      <div className="mt-6 grid gap-8 xl:grid-cols-[2fr_1fr]">
        <div className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="add-h" className="rounded-card border-border bg-surface border p-4">
            <h2 id="add-h" className="text-xl">
              {copy.add}
            </h2>
            <ActionForm action={saveRedirectAction} submitLabel={copy.save} className="mt-3">
              <div className="flex flex-wrap gap-3">
                <AdminInput
                  label={copy.from}
                  name="from"
                  placeholder="/product/old-name"
                  required
                  maxLength={300}
                  className="min-w-56 flex-1"
                />
                <AdminInput
                  label={copy.to}
                  name="to"
                  placeholder="/p/t-shirt/new-name"
                  required
                  maxLength={500}
                  className="min-w-56 flex-1"
                />
                <label className="flex flex-col gap-1 text-sm font-semibold">
                  {copy.type}
                  <select name="statusCode" className={field}>
                    <option value="301">{copy.permanent}</option>
                    <option value="302">{copy.temporary}</option>
                  </select>
                </label>
              </div>
            </ActionForm>
          </section>

          <form
            role="search"
            aria-label={copy.search}
            action="/admin/redirects"
            className="flex flex-wrap items-end gap-3"
          >
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {copy.search}
              <input type="search" name="q" defaultValue={q} className={`${field} w-64`} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {copy.source}
              <select name="source" defaultValue={source} className={field}>
                <option value="">{copy.allSources}</option>
                {Object.entries(copy.sources).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit" size="sm" variant="secondary">
              {t.admin.designs.apply}
            </Button>
          </form>

          {result.rows.length === 0 ? (
            <p className="text-fg-muted">{copy.none}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-border border-b text-left">
                    <th scope="col" className="py-2 pr-3">
                      {copy.fromCol}
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      {copy.toCol}
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      {copy.source}
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      {copy.hits}
                    </th>
                    <th scope="col" className="py-2">
                      <span className="sr-only">{t.admin.orders.actions}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((r) => (
                    <tr key={r.id} className="border-border border-b align-top">
                      <td className="py-2 pr-3 break-all">{r.fromPath}</td>
                      <td className="py-2 pr-3 break-all">
                        {r.toPath} {r.statusCode === 302 && <span className="text-fg-muted">(302)</span>}
                      </td>
                      <td className="py-2 pr-3">{copy.sources[r.source]}</td>
                      <td className="py-2 pr-3 tabular-nums">{r.hits}</td>
                      <td className="py-2">
                        <form action={deleteRedirectAction}>
                          <input type="hidden" name="redirectId" value={r.id} />
                          <button
                            type="submit"
                            aria-label={copy.delete(r.fromPath)}
                            className="text-danger font-semibold underline"
                          >
                            ×
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager base="/admin/redirects" params={{ q, source }} {...result} />
        </div>

        <section aria-labelledby="misses-h" className="flex flex-col gap-3">
          <h2 id="misses-h" className="text-xl">
            {copy.misses}
          </h2>
          <p className="text-fg-muted text-sm">{copy.missesHint}</p>
          {misses.length === 0 ? (
            <p className="text-fg-muted text-sm">{copy.noMisses}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {misses.map((m) => (
                <li key={m.id} className="rounded-card border-border bg-surface border p-3 text-sm">
                  <p className="font-semibold break-all">{m.path}</p>
                  <p className="text-fg-muted text-xs">
                    {m.hits} × · {formatDateTime(m.lastSeen)}
                  </p>
                  <ActionForm action={saveRedirectAction} submitLabel={copy.fix(m.path)} className="mt-2">
                    <input type="hidden" name="from" value={m.path} />
                    <input type="hidden" name="statusCode" value="301" />
                    <AdminInput
                      label={copy.redirectTo}
                      name="to"
                      placeholder="/shop"
                      required
                      maxLength={500}
                    />
                  </ActionForm>
                  <form action={dismissMissAction} className="mt-2">
                    <input type="hidden" name="missId" value={m.id} />
                    <button type="submit" className="text-fg-muted text-xs font-semibold underline">
                      {copy.dismiss(m.path)}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
