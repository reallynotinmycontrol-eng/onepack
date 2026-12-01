import type { ReactNode } from "react";
import { Breadcrumbs } from "@/components/catalogue/breadcrumbs";
import { Container } from "@/components/ui/container";
import { t } from "@/content/strings";

/** Simple text page: breadcrumb, heading, readable column. */
export function ProsePage({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <Container className="py-10">
      <Breadcrumbs items={[{ href: "/", label: t.catalogue.home }, { label: title }]} />
      <div className="mt-4 max-w-3xl">
        <h1 className="text-4xl">{title}</h1>
        {intro && <p className="text-fg-muted mt-3 text-lg">{intro}</p>}
        <div className="mt-8 flex flex-col gap-4">{children}</div>
      </div>
    </Container>
  );
}
