import type { Metadata } from "next";
import { t } from "@/content/strings";

export const metadata: Metadata = { title: t.admin.title, robots: { index: false, follow: false } };

/** Bare layout for printable pages (no admin header). Each page checks the session itself. */
export default function PrintLayout({ children }: LayoutProps<"/admin">) {
  return (
    <main id="main" className="mx-auto w-full max-w-[210mm] bg-white p-6 text-black print:p-0">
      {children}
    </main>
  );
}
