import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Breadcrumbs } from "@/components/catalogue/breadcrumbs";
import { Container } from "@/components/ui/container";
import { t } from "@/content/strings";
import { getThemes } from "@/lib/catalogue";

export const metadata: Metadata = {
  title: t.catalogue.themesTitle,
  description: t.catalogue.themesIntro,
  alternates: { canonical: "/themes" },
};

export default function ThemesPage() {
  return (
    <Container className="py-10">
      <Breadcrumbs items={[{ href: "/", label: t.catalogue.home }, { label: t.catalogue.themesTitle }]} />
      <h1 className="mt-4 text-4xl">{t.catalogue.themesTitle}</h1>
      <p className="text-fg-muted mt-2">{t.catalogue.themesIntro}</p>
      <Suspense fallback={<p className="text-fg-muted mt-8">{t.catalogue.loading}</p>}>
        <ThemeList />
      </Suspense>
    </Container>
  );
}

export async function ThemeList() {
  await connection(); // catalogue data is read at request time, never during the build
  const themes = await getThemes();
  if (themes.length === 0) return <p className="text-fg-muted mt-8">{t.catalogue.empty}</p>;
  return (
    <ul className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {themes.map((th) => (
        <li key={th.slug}>
          <Link
            href={`/themes/${th.slug}`}
            className="rounded-card bg-primary text-primary-fg shadow-card hover:shadow-card-hover flex h-full flex-col justify-between gap-6 p-6 transition-shadow"
          >
            <span className="font-display text-2xl">{th.name}</span>
            <span className="text-sm opacity-90">{t.catalogue.themeDesigns(th.designCount)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
