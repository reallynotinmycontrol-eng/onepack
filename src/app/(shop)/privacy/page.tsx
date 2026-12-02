import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-document";
import { legal } from "@/content/strings";

export const metadata: Metadata = { title: legal.privacy.title, alternates: { canonical: "/privacy" } };

export default function PrivacyPage() {
  return <LegalPage doc={legal.privacy} />;
}
