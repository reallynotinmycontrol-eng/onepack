import { Suspense } from "react";
import { ActionForm, AdminCheckbox, AdminInput, AdminTextarea } from "@/components/admin/action-form";
import { t } from "@/content/strings";
import { listShipping, readSettings } from "@/lib/admin/catalogue";
import { saveSettingsAction, saveShippingRateAction } from "@/lib/admin/catalogue-actions";
import { requireAdmin } from "@/lib/admin/session";
import { db } from "@/lib/db";

export default function SettingsPage() {
  return (
    <Suspense fallback={<p className="text-fg-muted">{t.admin.loading}</p>}>
      <Settings />
    </Suspense>
  );
}

const chf = (r: number) => (r / 100).toFixed(2);

async function Settings() {
  await requireAdmin(["OWNER"]);
  const copy = t.admin.settings;
  const [s, zones] = await Promise.all([readSettings(db), listShipping(db)]);
  return (
    <>
      <h1 className="text-3xl">{copy.title}</h1>
      <p className="text-fg-muted mt-2">{copy.ownerOnly}</p>

      <div className="mt-6 grid gap-8 lg:grid-cols-2">
        <ActionForm action={saveSettingsAction} submitLabel={copy.save}>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-xl font-semibold">{copy.vat}</legend>
            <AdminInput
              label={copy.vatRate}
              name="vatRate"
              defaultValue={(s["vat.rateBasisPoints"] / 100).toString()}
              inputMode="decimal"
              required
              className="max-w-40"
            />
            <AdminCheckbox
              label={copy.vatRegistered}
              name="vatRegistered"
              defaultChecked={s["vat.registered"]}
            />
            <AdminInput
              label={copy.vatNumber}
              name="vatNumber"
              defaultValue={s["vat.number"] ?? ""}
              maxLength={40}
              className="max-w-72"
            />
          </fieldset>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-xl font-semibold">{copy.pricing}</legend>
            <AdminInput
              label={copy.secondSide}
              name="secondSide"
              defaultValue={chf(s["pricing.secondSideSurchargeRappen"])}
              inputMode="decimal"
              required
              className="max-w-40"
            />
          </fieldset>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-xl font-semibold">{copy.emails}</legend>
            <AdminTextarea
              label={copy.orderConfirmationIntro}
              name="orderConfirmationIntro"
              defaultValue={s["email.orderConfirmationIntro"]}
              rows={2}
              required
              maxLength={1000}
            />
            <AdminTextarea
              label={copy.shippedIntro}
              name="shippedIntro"
              defaultValue={s["email.shippedIntro"]}
              rows={2}
              required
              maxLength={1000}
            />
            <AdminTextarea
              label={copy.readyForPickupIntro}
              name="readyForPickupIntro"
              defaultValue={s["email.readyForPickupIntro"]}
              rows={2}
              required
              maxLength={1000}
            />
          </fieldset>
        </ActionForm>

        <section aria-labelledby="shipping-h" className="flex flex-col gap-4">
          <h2 id="shipping-h" className="text-xl">
            {copy.shipping}
          </h2>
          <p className="text-fg-muted text-sm">{copy.shippingHint}</p>
          {zones.map((z) => (
            <div key={z.id} className="rounded-card border-border bg-surface border p-4">
              <h3 className="text-lg">{copy.zone(z.name)}</h3>
              <p className="text-fg-muted text-xs">{copy.countries(z.countries.join(", "))}</p>
              {z.rates.map((r) => (
                <ActionForm
                  key={r.id}
                  action={saveShippingRateAction}
                  submitLabel={copy.saveRate(r.name)}
                  className="border-border mt-3 border-t pt-3"
                >
                  <input type="hidden" name="rateId" value={r.id} />
                  <p className="font-semibold">{r.name}</p>
                  <div className="flex flex-wrap gap-3">
                    <AdminInput
                      label={copy.price}
                      name="price"
                      defaultValue={chf(r.priceRappen)}
                      inputMode="decimal"
                      required
                      className="w-28"
                    />
                    <AdminInput
                      label={copy.freeFrom}
                      name="freeFrom"
                      defaultValue={r.freeFromRappen === null ? "" : chf(r.freeFromRappen)}
                      inputMode="decimal"
                      className="w-48"
                    />
                    <AdminInput
                      label={copy.minDays}
                      name="minDays"
                      defaultValue={r.minDays ?? ""}
                      inputMode="numeric"
                      className="w-24"
                    />
                    <AdminInput
                      label={copy.maxDays}
                      name="maxDays"
                      defaultValue={r.maxDays ?? ""}
                      inputMode="numeric"
                      className="w-24"
                    />
                  </div>
                  <AdminCheckbox label={copy.rateActive} name="active" defaultChecked={r.active} />
                </ActionForm>
              ))}
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
