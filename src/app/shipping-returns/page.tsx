import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { ProsePage } from "@/components/layout/prose-page";
import { t } from "@/content/strings";
import { getShippingRates } from "@/lib/catalogue";
import { formatChf } from "@/lib/money";

const copy = t.pages.shipping;

export const metadata: Metadata = { title: copy.title, alternates: { canonical: "/shipping-returns" } };

export default function ShippingReturnsPage() {
  return (
    <ProsePage title={copy.title} intro={copy.intro}>
      <Suspense fallback={<p className="text-fg-muted">{t.catalogue.loading}</p>}>
        <RatesTable />
      </Suspense>
      <h2 className="mt-8 text-2xl">{copy.returnsTitle}</h2>
      {copy.returns.map((p) => (
        <p key={p}>{p}</p>
      ))}
    </ProsePage>
  );
}

/** Rates come from the same table checkout uses, so this page can't drift from what customers pay. */
async function RatesTable() {
  await connection();
  const zones = await getShippingRates();
  return (
    // Focusable + labelled so keyboard users can scroll it on narrow screens.
    <div className="overflow-x-auto" role="region" aria-labelledby="rates-caption" tabIndex={0}>
      <table className="w-full min-w-lg border-collapse text-left">
        <caption id="rates-caption" className="sr-only">
          {copy.ratesCaption}
        </caption>
        <thead>
          <tr className="border-primary border-b-2 text-sm">
            <th scope="col" className="py-2 pr-4">
              {copy.zone}
            </th>
            <th scope="col" className="py-2 pr-4">
              {copy.method}
            </th>
            <th scope="col" className="py-2 pr-4">
              {copy.price}
            </th>
            <th scope="col" className="py-2">
              {copy.delivery}
            </th>
          </tr>
        </thead>
        <tbody>
          {zones.flatMap((z) =>
            z.rates.map((r, i) => (
              <tr key={`${z.zone}-${r.name}`} className="border-border border-b">
                {i === 0 && (
                  <th scope="rowgroup" rowSpan={z.rates.length} className="py-3 pr-4 align-top font-semibold">
                    {z.zone}
                  </th>
                )}
                <td className="py-3 pr-4">{r.name}</td>
                <td className="py-3 pr-4 tabular-nums">
                  {r.priceRappen === 0 ? copy.free : formatChf(r.priceRappen)}
                  {r.freeFromRappen !== null && (
                    <span className="text-fg-muted block text-sm">
                      {copy.freeFrom(formatChf(r.freeFromRappen))}
                    </span>
                  )}
                </td>
                <td className="py-3">{r.days ? copy.days(r.days) : "—"}</td>
              </tr>
            )),
          )}
        </tbody>
      </table>
    </div>
  );
}
