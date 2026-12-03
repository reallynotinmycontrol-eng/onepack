import { Analytics } from "@/components/monitoring/analytics";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { SkipLink } from "@/components/layout/skip-link";

/** The public shop's chrome: skip link, header with cart, footer with the Impressum link. */
export default function ShopLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SkipLink />
      <SiteHeader />
      {/* At least a screen tall: the footer starts below the fold, so content streaming in doesn't move it into view. */}
      <main id="main" tabIndex={-1} className="min-h-svh flex-1 focus:outline-none">
        {children}
      </main>
      <SiteFooter />
      <Analytics />
    </>
  );
}
