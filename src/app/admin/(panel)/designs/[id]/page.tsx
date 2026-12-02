import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, AdminCheckbox, AdminInput, AdminTextarea } from "@/components/admin/action-form";
import { ArtworkUpload } from "@/components/admin/artwork-upload";
import { Badge } from "@/components/ui/badge";
import { t } from "@/content/strings";
import { getDesign } from "@/lib/admin/catalogue";
import { saveDesignAction, toggleListingAction } from "@/lib/admin/catalogue-actions";
import { requireAdmin } from "@/lib/admin/session";
import { db } from "@/lib/db";

type Props = PageProps<"/admin/designs/[id]">;

export default function DesignPage({ params }: Props) {
  return (
    <Suspense fallback={<p className="text-fg-muted">{t.admin.loading}</p>}>
      <Design params={params} />
    </Suspense>
  );
}

async function Design({ params }: Pick<Props, "params">) {
  await requireAdmin();
  const { id } = await params;
  const [design, themes] = await Promise.all([
    getDesign(db, id.slice(0, 40)),
    db.theme.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  if (!design) notFound();
  const copy = t.admin.designs;

  return (
    <>
      <p>
        <Link href="/admin/designs" className="text-primary text-sm font-semibold underline">
          ← {copy.back}
        </Link>
      </p>
      <h1 className="mt-2 text-3xl">
        {design.number} · {design.title}
      </h1>

      <div className="mt-6 grid gap-8 lg:grid-cols-[2fr_1fr]">
        <section aria-labelledby="details-h" className="flex flex-col gap-4">
          <h2 id="details-h" className="text-2xl">
            {copy.details}
          </h2>
          <ActionForm action={saveDesignAction} submitLabel={copy.save}>
            <input type="hidden" name="designId" value={design.id} />
            <AdminInput
              label={copy.titleField}
              name="title"
              defaultValue={design.title}
              required
              maxLength={120}
            />
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {copy.theme}
              <select
                name="themeId"
                defaultValue={design.themeId ?? ""}
                className="rounded-control border-border-strong bg-surface h-10 border px-3 font-normal"
              >
                <option value="">{copy.noTheme}</option>
                {themes.map((th) => (
                  <option key={th.id} value={th.id}>
                    {th.name}
                  </option>
                ))}
              </select>
            </label>
            <AdminInput label={copy.tags} name="tags" defaultValue={design.tags.join(", ")} maxLength={600} />
            <AdminCheckbox label={copy.active} name="active" defaultChecked={design.active} />
            <AdminCheckbox
              label={copy.hiddenForLicensing}
              name="hiddenForLicensing"
              defaultChecked={design.hiddenForLicensing}
            />
            <AdminTextarea
              label={copy.licensingNote}
              name="licensingNote"
              defaultValue={design.licensingNote ?? ""}
              rows={2}
              maxLength={500}
            />
          </ActionForm>

          <h2 className="mt-4 text-2xl">{copy.garments}</h2>
          <p className="text-fg-muted text-sm">{copy.garmentsHint}</p>
          <ul className="divide-border border-border divide-y border-y">
            {design.listings.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold">
                    {l.garment.name}{" "}
                    <Badge tone={l.active ? "success" : "neutral"}>
                      {l.active ? copy.shown : copy.hidden}
                    </Badge>
                  </p>
                  {l.legacyUrl && (
                    <p className="text-fg-muted text-xs break-all">
                      {copy.oldUrl}: {l.legacyUrl}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-3 text-sm">
                  <Link href={`/p/${l.garment.slug}/${design.slug}`} className="text-primary underline">
                    {copy.view}
                  </Link>
                  <form action={toggleListingAction}>
                    <input type="hidden" name="listingId" value={l.id} />
                    <input type="hidden" name="active" value={l.active ? "false" : "true"} />
                    <button
                      type="submit"
                      aria-label={`${l.active ? copy.hide : copy.showListing} ${l.garment.name}`}
                      className="border-border-strong text-primary hover:bg-primary-soft rounded-full border px-3 py-1 font-semibold"
                    >
                      {l.active ? copy.hide : copy.showListing}
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="artwork-h" className="flex flex-col gap-4">
          <h2 id="artwork-h" className="text-2xl">
            {copy.artwork}
          </h2>
          {design.previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={design.previewUrl}
              alt={design.title}
              className="rounded-card bg-surface-muted w-full max-w-xs"
            />
          )}
          {design.artworkUrl ? (
            <p className="text-sm">
              {copy.artworkCurrent}:{" "}
              <a href={design.artworkUrl} className="text-primary break-all underline">
                {design.artworkUrl.split("/").pop()}
              </a>
            </p>
          ) : (
            <p className="text-fg-muted text-sm">{copy.artworkMissing}</p>
          )}
          <ArtworkUpload designId={design.id} />
        </section>
      </div>
    </>
  );
}
