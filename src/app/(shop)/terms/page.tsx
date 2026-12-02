import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-document";
import { legal } from "@/content/strings";

export const metadata: Metadata = { title: legal.terms.title, alternates: { canonical: "/terms" } };

export default function TermsPage() {
  return <LegalPage doc={legal.terms} />;
}
