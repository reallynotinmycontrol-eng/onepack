import type { Metadata } from "next";
import { ProsePage } from "@/components/layout/prose-page";
import { t } from "@/content/strings";

const copy = t.pages.faq;

export const metadata: Metadata = { title: copy.title, alternates: { canonical: "/faq" } };

export default function FaqPage() {
  return (
    <ProsePage title={copy.title}>
      <div className="divide-border border-border flex flex-col divide-y border-y">
        {copy.items.map((item) => (
          <details key={item.q} className="group py-4">
            <summary className="rounded-control text-primary flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
              <h2 className="text-primary font-sans text-lg font-semibold">{item.q}</h2>
              <span aria-hidden="true" className="text-2xl transition-transform group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="mt-3">{item.a}</p>
          </details>
        ))}
      </div>
    </ProsePage>
  );
}
