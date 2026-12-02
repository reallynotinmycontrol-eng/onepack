import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { t } from "@/content/strings";
import { signOutAction } from "@/lib/admin/actions";
import { requireAdmin } from "@/lib/admin/session";

export const metadata: Metadata = { title: t.admin.title, robots: { index: false, follow: false } };

const NAV = [
  { href: "/admin", label: t.admin.navItems.orders, ownerOnly: false },
  { href: "/admin/designs", label: t.admin.navItems.designs, ownerOnly: false },
  { href: "/admin/uploads", label: t.admin.navItems.uploads, ownerOnly: false },
  { href: "/admin/garments", label: t.admin.navItems.garments, ownerOnly: true },
  { href: "/admin/redirects", label: t.admin.navItems.redirects, ownerOnly: true },
  { href: "/admin/settings", label: t.admin.navItems.settings, ownerOnly: true },
];

export default function AdminPanelLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<p className="text-fg-muted p-8">{t.admin.loading}</p>}>
      <Panel>{children}</Panel>
    </Suspense>
  );
}

/** Checks the session on the server before rendering anything of the admin. */
async function Panel({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-border bg-surface border-b">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <Link href="/admin" aria-label={t.admin.title}>
            <Logo className="text-xl" />
          </Link>
          <nav aria-label={t.admin.nav}>
            <ul className="flex flex-wrap gap-1">
              {NAV.filter((n) => admin.role === "OWNER" || !n.ownerOnly).map((n) => (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    className="text-primary hover:bg-primary-soft rounded-full px-3 py-2 text-sm font-semibold"
                  >
                    {n.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <form action={signOutAction} className="flex items-center gap-3 text-sm">
            <span className="text-fg-muted">{t.admin.signedInAs(admin.name, admin.role)}</span>
            <Button type="submit" size="sm" variant="secondary">
              {t.admin.signOut}
            </Button>
          </form>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-8">
        {children}
      </main>
    </div>
  );
}
