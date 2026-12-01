import { t } from "@/content/strings";

export default function Home() {
  return (
    <section className="mx-auto flex max-w-3xl flex-col items-start gap-4 px-6 py-24">
      <h1 className="text-brand-green text-5xl font-bold tracking-tight">{t.brand.name}</h1>
      <p className="text-2xl">{t.brand.tagline}</p>
      <p className="opacity-80">{t.home.comingSoon}</p>
    </section>
  );
}
