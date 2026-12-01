import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Container } from "@/components/ui/container";
import { t } from "@/content/strings";
import { MobileNav } from "./mobile-nav";
import { mainNav } from "./nav-links";

export function SiteHeader() {
  return (
    <header className="border-border bg-bg relative border-b">
      <Container className="flex h-16 items-center justify-between gap-4">
        <Link href="/" aria-label={t.a11y.home} className="rounded-control">
          <Logo />
        </Link>

        <nav aria-label={t.a11y.mainNav} className="hidden md:block">
          <ul className="flex items-center gap-1">
            {mainNav.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="text-primary hover:bg-primary-soft rounded-full px-4 py-2 font-semibold"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-1">
          {/* TODO(cart module): show the item count. */}
          <Link
            href="/cart"
            className="text-primary hover:bg-primary-soft inline-flex size-11 items-center justify-center rounded-full"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M6 7h12l-1 13H7L6 7z" strokeLinejoin="round" />
              <path d="M9 7a3 3 0 016 0" />
            </svg>
            <span className="sr-only">{t.nav.cart}</span>
          </Link>
          <MobileNav />
        </div>
      </Container>
    </header>
  );
}
