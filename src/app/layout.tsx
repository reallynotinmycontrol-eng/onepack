import type { Metadata } from "next";
import { Archivo_Black, Geist } from "next/font/google";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { SkipLink } from "@/components/layout/skip-link";
import { t } from "@/content/strings";
import "./globals.css";

// TODO(onepac): provisional typefaces. Replace with the brand fonts from the client demo.
const body = Geist({ variable: "--font-body", subsets: ["latin"] });
const heading = Archivo_Black({ variable: "--font-heading", weight: "400", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: `${t.brand.name} · ${t.brand.tagline}`, template: `%s · ${t.brand.name}` },
  description: "Print-on-demand clothing from Zürich. Design your own T-shirt in 3D.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${body.variable} ${heading.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <SkipLink />
        <SiteHeader />
        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
