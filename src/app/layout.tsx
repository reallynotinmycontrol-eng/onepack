import type { Metadata } from "next";
import Link from "next/link";
import { Geist } from "next/font/google";
import { t } from "@/content/strings";
import "./globals.css";

// TODO(onepac): replace with the brand typefaces from the client demo (UI design, days 1–5).
const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: `${t.brand.name} · ${t.brand.tagline}`, template: `%s · ${t.brand.name}` },
  description: "Print-on-demand clothing from Zürich. Design your own T-shirt in 3D.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <main className="flex-1">{children}</main>
        {/* Impressum must be linked in every footer (UWG Art. 3(1)(s)). */}
        <footer className="border-brand-green/15 border-t px-6 py-8 text-sm">
          <nav aria-label="Legal" className="flex flex-wrap gap-x-6 gap-y-2">
            <Link href="/impressum">{t.footer.impressum}</Link>
            <Link href="/privacy">{t.footer.privacy}</Link>
            <Link href="/terms">{t.footer.terms}</Link>
            <Link href="/shipping-returns">{t.footer.shippingReturns}</Link>
          </nav>
          <p className="mt-4 opacity-80">
            {t.brand.name} · {t.footer.address}
          </p>
        </footer>
      </body>
    </html>
  );
}
