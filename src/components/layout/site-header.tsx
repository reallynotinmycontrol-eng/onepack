import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Container } from "@/components/ui/container";
import { t } from "@/content/strings";
import { Suspense } from "react";
import { CartCount, CartLink } from "./cart-link";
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
          <Suspense fallback={<CartLink count={0} />}>
            <CartCount />
          </Suspense>
          <MobileNav />
        </div>
      </Container>
    </header>
  );
}
