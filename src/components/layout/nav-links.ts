import { t } from "@/content/strings";

export const mainNav = [
  { href: "/shop", label: t.nav.shop },
  { href: "/themes", label: t.nav.themes },
  { href: "/studio", label: t.nav.studio },
  { href: "/about", label: t.nav.about },
] as const;
