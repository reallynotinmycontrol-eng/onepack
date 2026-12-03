import { Suspense } from "react";
import { ActionForm, AdminCheckbox, AdminInput, AdminTextarea } from "@/components/admin/action-form";
import { ModelUpload } from "@/components/admin/model-upload";
import { Badge } from "@/components/ui/badge";
import { t } from "@/content/strings";
import { listGarments } from "@/lib/admin/catalogue";
import { saveGarmentAction } from "@/lib/admin/catalogue-actions";
import { requireAdmin } from "@/lib/admin/session";
import { db } from "@/lib/db";

export default function GarmentsPage() {
  return (
    <Suspense fallback={<p className="text-fg-muted">{t.admin.loading}</p>}>
      <Garments />
    </Suspense>
  );
}

const chf = (r: number) => (r / 100).toFixed(2);
const signed = (r: number) => (r > 0 ? `+${chf(r)}` : chf(r));

async function Garments() {
  await requireAdmin(["OWNER"]);
  const copy = t.admin.garments;
  const garments = await listGarments(db);
  return (
    <>
      <h1 className="text-3xl">{copy.title}</h1>
      <p className="text-fg-muted mt-2">{copy.intro}</p>
      <p className="text-sm">{t.admin.ownerOnly}</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {garments.map((g) => (
          <section
            key={g.id}
            aria-labelledby={`g-${g.id}`}
            className="rounded-card border-border bg-surface border p-4"
          >
            <h2 id={`g-${g.id}`} className="flex flex-wrap items-center gap-2 text-xl">
              {g.name}
              {g.studioEnabled && <Badge tone="brand">{copy.studio}</Badge>}
              {!g.active && <Badge>{t.admin.designs.inactive}</Badge>}
            </h2>
            <p className="text-fg-muted text-xs">
              {g.code} · {copy.listings(g._count.listings)} · {copy.printAreas}:{" "}
              {g.printAreas
                .map((a) => copy.area(a.side === "FRONT" ? "Front" : "Back", a.widthMm, a.heightMm))
                .join(", ")}
            </p>
            <ActionForm action={saveGarmentAction} submitLabel={copy.save(g.name)} className="mt-3">
              <input type="hidden" name="garmentId" value={g.id} />
              <AdminInput
                label={copy.basePrice}
                name="basePrice"
                defaultValue={chf(g.basePriceRappen)}
                inputMode="decimal"
                required
                className="max-w-40"
              />
              <fieldset className="flex flex-wrap gap-3">
                <legend className="sr-only">{copy.intro}</legend>
                {g.sizeDeltas.map((s) => (
                  <AdminInput
                    key={s.sizeId}
                    label={copy.sizeAdjust(s.code)}
                    name={`delta:${s.sizeId}`}
                    defaultValue={s.deltaRappen === null ? "" : signed(s.deltaRappen)}
                    placeholder={s.deltaRappen === null ? copy.mixed : undefined}
                    inputMode="decimal"
                    required
                    className="w-28"
                  />
                ))}
              </fieldset>
              <AdminCheckbox label={copy.active} name="active" defaultChecked={g.active} />
              <AdminTextarea
                label={copy.template}
                name="descriptionTemplate"
                defaultValue={g.descriptionTemplate ?? ""}
                rows={3}
                maxLength={4000}
              />
            </ActionForm>
            {g.studioEnabled && <ModelUpload garmentId={g.id} garmentName={g.name} modelUrl={g.modelUrl} />}
          </section>
        ))}
      </div>
    </>
  );
}
