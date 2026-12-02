import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { t } from "@/content/strings";

export default function NotFound() {
  return (
    <Container className="py-24">
      <h1 className="text-4xl">{t.catalogue.notFoundTitle}</h1>
      <p className="text-fg-muted mt-3">{t.catalogue.notFoundBody}</p>
      <ButtonLink href="/shop" className="mt-8">
        {t.catalogue.backToShop}
      </ButtonLink>
    </Container>
  );
}
