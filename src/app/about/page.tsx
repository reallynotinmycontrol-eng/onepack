import type { Metadata } from "next";
import { ProsePage } from "@/components/layout/prose-page";
import { ButtonLink } from "@/components/ui/button";
import { t } from "@/content/strings";

const copy = t.pages.about;

export const metadata: Metadata = { title: copy.title, alternates: { canonical: "/about" } };

export default function AboutPage() {
  return (
    <ProsePage title={copy.title}>
      {copy.body.map((p) => (
        <p key={p}>{p}</p>
      ))}
      <div className="mt-4 flex flex-wrap gap-3">
        <ButtonLink href="/shop">{t.home.ctaShop}</ButtonLink>
        <ButtonLink href="/studio" variant="secondary">
          {t.home.ctaStudio}
        </ButtonLink>
      </div>
    </ProsePage>
  );
}
