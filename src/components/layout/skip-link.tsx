import { t } from "@/content/strings";

export function SkipLink() {
  return (
    <a
      href="#main"
      className="focus:rounded-control focus:bg-primary focus:text-primary-fg sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2"
    >
      {t.a11y.skipToContent}
    </a>
  );
}
