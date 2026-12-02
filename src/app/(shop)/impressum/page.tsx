import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { LegalPage } from "@/components/legal/legal-document";
import { legal, operator } from "@/content/strings";
import { getVatInfo } from "@/lib/catalogue";

const labels = legal.impressumLabels;

export const metadata: Metadata = { title: legal.impressum.title, alternates: { canonical: "/impressum" } };

/** Swiss Impressum (UWG Art. 3(1)(s)): identity, address and email, linked from every footer. */
export default function ImpressumPage() {
  return (
    <LegalPage doc={legal.impressum}>
      <section aria-labelledby="operator-h" className="flex flex-col gap-2">
        <h2 id="operator-h" className="text-2xl">
          {labels.operator}
        </h2>
        <address className="not-italic">
          {operator.legalName}
          <br />
          {operator.street}
          <br />
          {operator.postcode} {operator.city}
          <br />
          {operator.country}
        </address>
        {operator.responsible && (
          <p>
            {labels.responsible}: {operator.responsible}
          </p>
        )}
      </section>
      <section aria-labelledby="contact-h" className="flex flex-col gap-2">
        <h2 id="contact-h" className="mt-4 text-2xl">
          {labels.contact}
        </h2>
        <p>
          {labels.email}:{" "}
          <a href={`mailto:${operator.email}`} className="text-primary underline underline-offset-4">
            {operator.email}
          </a>
        </p>
        {operator.phone && (
          <p>
            {labels.phone}:{" "}
            <a href={`tel:${operator.phone.replace(/\s/g, "")}`} className="text-primary underline">
              {operator.phone}
            </a>
          </p>
        )}
        {operator.uid && (
          <p>
            {labels.uid}: {operator.uid}
          </p>
        )}
        {operator.commercialRegister && (
          <p>
            {labels.register}: {operator.commercialRegister}
          </p>
        )}
        <Suspense fallback={null}>
          <VatNumber />
        </Suspense>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="mt-4 text-2xl">{labels.disclaimerHeading}</h2>
        <p>{labels.disclaimer}</p>
        <h2 className="mt-4 text-2xl">{labels.copyrightHeading}</h2>
        <p>{labels.copyright}</p>
      </section>
    </LegalPage>
  );
}

/** The VAT number comes from the admin settings, shown once the shop is registered. */
async function VatNumber() {
  await connection();
  const vat = await getVatInfo();
  if (!vat.registered || !vat.number) return null;
  return (
    <p>
      {labels.vat}: {vat.number}
    </p>
  );
}
