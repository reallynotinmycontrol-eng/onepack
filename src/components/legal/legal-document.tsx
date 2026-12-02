import type { ReactNode } from "react";
import { ProsePage } from "@/components/layout/prose-page";
import { legal, type LegalDocument } from "@/content/strings";

/** A legal page: title, draft notice while unconfirmed, sections, last-updated date. */
export function LegalPage({ doc, children }: { doc: LegalDocument; children?: ReactNode }) {
  return (
    <ProsePage title={doc.title} intro={doc.intro}>
      {doc.draft && (
        <p role="note" className="rounded-card border-warning bg-warning-soft border px-4 py-3 text-sm">
          {legal.draftNotice}
        </p>
      )}
      {children}
      {doc.sections.map((s) => (
        <section key={s.heading} className="flex flex-col gap-3">
          <h2 className="mt-4 text-2xl">{s.heading}</h2>
          {s.paragraphs?.map((p) => (
            <p key={p}>{p}</p>
          ))}
          {s.list && (
            <ul className="flex list-disc flex-col gap-2 pl-6">
              {s.list.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <p className="text-fg-muted mt-6 text-sm">
        {legal.updatedLabel}: {doc.updated}
      </p>
    </ProsePage>
  );
}
