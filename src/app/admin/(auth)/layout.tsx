import type { Metadata } from "next";
import { Logo } from "@/components/brand/logo";
import { t } from "@/content/strings";

export const metadata: Metadata = { title: t.admin.title, robots: { index: false, follow: false } };

export default function AdminAuthLayout({ children }: LayoutProps<"/admin">) {
  return (
    <main id="main" className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-16">
      <Logo />
      {children}
    </main>
  );
}
