import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { t } from "@/content/strings";

export default function Home() {
  return (
    <Container className="py-16 sm:py-24">
      <div className="max-w-2xl">
        <h1 className="text-5xl leading-tight sm:text-6xl">{t.home.heroTitle}</h1>
        <p className="text-fg-muted mt-4 text-lg">{t.home.heroBody}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href="/studio" size="lg">
            {t.home.ctaStudio}
          </ButtonLink>
          <ButtonLink href="/shop" size="lg" variant="secondary">
            {t.home.ctaShop}
          </ButtonLink>
        </div>
      </div>
    </Container>
  );
}
