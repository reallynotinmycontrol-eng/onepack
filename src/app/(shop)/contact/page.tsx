import type { Metadata } from "next";
import { ProsePage } from "@/components/layout/prose-page";
import { t } from "@/content/strings";

const copy = t.pages.contact;

export const metadata: Metadata = { title: copy.title, alternates: { canonical: "/contact" } };

export default function ContactPage() {
  return (
    <ProsePage title={copy.title} intro={copy.intro}>
      <dl className="grid gap-6 sm:grid-cols-2">
        <div>
          <dt className="text-fg-muted text-sm font-semibold">{copy.addressLabel}</dt>
          <dd className="mt-1">
            <address className="not-italic">
              ONE·PAC
              <br />
              Heinrichstrasse 75
              <br />
              8005 Zürich, Switzerland
            </address>
            {copy.hours && <p className="text-fg-muted mt-2 text-sm">{copy.hours}</p>}
          </dd>
        </div>
        <div>
          <dt className="text-fg-muted text-sm font-semibold">{copy.emailLabel}</dt>
          <dd className="mt-1">
            <a
              href={`mailto:${copy.email}`}
              className="text-primary font-semibold underline underline-offset-4"
            >
              {copy.email}
            </a>
          </dd>
          {copy.phone && (
            <>
              <dt className="text-fg-muted mt-4 text-sm font-semibold">{copy.phoneLabel}</dt>
              <dd className="mt-1">
                <a
                  href={`tel:${copy.phone.replace(/\s/g, "")}`}
                  className="text-primary font-semibold underline underline-offset-4"
                >
                  {copy.phone}
                </a>
              </dd>
            </>
          )}
        </div>
      </dl>
    </ProsePage>
  );
}
