import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Container } from "@/components/ui/container";
import { t } from "@/content/strings";

const help = [
  { href: "/faq", label: t.footer.faq },
  { href: "/shipping-returns", label: t.footer.shippingReturns },
  { href: "/contact", label: t.footer.contact },
];

// The Impressum must be linked from every page footer (UWG Art. 3(1)(s)).
const legal = [
  { href: "/impressum", label: t.footer.impressum },
  { href: "/privacy", label: t.footer.privacy },
  { href: "/terms", label: t.footer.terms },
];

export function SiteFooter() {
  return (
    <footer className="bg-primary text-primary-fg mt-16">
      <Container className="grid gap-8 py-12 sm:grid-cols-3">
        <div>
          <Logo className="text-primary-fg" />
          <p className="mt-2">{t.brand.taglineAlt}</p>
          <address className="mt-4 text-sm not-italic opacity-90">{t.footer.address}</address>
        </div>
        <FooterNav heading={t.footer.helpHeading} links={help} />
        <FooterNav heading={t.footer.legalHeading} links={legal} />
      </Container>
    </footer>
  );
}

function FooterNav({ heading, links }: { heading: string; links: { href: string; label: string }[] }) {
  return (
    <nav aria-label={heading}>
      <h2 className="text-primary-fg font-sans text-sm font-semibold tracking-wide uppercase">{heading}</h2>
      <ul className="mt-3 flex flex-col gap-2">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="underline-offset-4 hover:underline">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
