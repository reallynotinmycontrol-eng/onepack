import type { Metadata } from "next";
import { Archivo_Black, Bebas_Neue, Permanent_Marker } from "next/font/google";
import { connection } from "next/server";
import { Suspense } from "react";
import { Breadcrumbs } from "@/components/catalogue/breadcrumbs";
import { StudioLoader } from "@/components/studio/studio-loader";
import { Container } from "@/components/ui/container";
import { t } from "@/content/strings";
import { getStudioConfig } from "@/lib/studio/config";

// Text fonts offered in the studio (CLAUDE.md section 6).
const archivo = Archivo_Black({ weight: "400", subsets: ["latin"], variable: "--font-studio-archivo" });
const bebas = Bebas_Neue({ weight: "400", subsets: ["latin"], variable: "--font-studio-bebas" });
const marker = Permanent_Marker({ weight: "400", subsets: ["latin"], variable: "--font-studio-marker" });

const FONTS = [
  { id: "archivo-black", label: "Archivo Black", family: archivo.style.fontFamily },
  { id: "bebas-neue", label: "Bebas Neue", family: bebas.style.fontFamily },
  { id: "permanent-marker", label: "Permanent Marker", family: marker.style.fontFamily },
];

export const metadata: Metadata = {
  title: t.studio.title,
  description: t.studio.intro,
  alternates: { canonical: "/studio" },
};

export default function StudioPage() {
  return (
    <Container className={`py-10 ${archivo.variable} ${bebas.variable} ${marker.variable}`}>
      <Breadcrumbs items={[{ href: "/", label: t.catalogue.home }, { label: t.studio.title }]} />
      <h1 className="mt-4 text-4xl">{t.studio.title}</h1>
      <p className="text-fg-muted mt-2 max-w-2xl">{t.studio.intro}</p>
      <div className="mt-8">
        <Suspense fallback={<p className="text-fg-muted py-24 text-center">{t.studio.loading}</p>}>
          <Studio />
        </Suspense>
      </div>
    </Container>
  );
}

async function Studio() {
  await connection(); // studio settings come from the database at request time
  const config = await getStudioConfig();
  if (!config) return <p className="text-fg-muted py-12">{t.studio.unavailable}</p>;
  return <StudioLoader config={config} fonts={FONTS} />;
}
