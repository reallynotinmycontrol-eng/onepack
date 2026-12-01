/**
 * All user-facing copy lives here so a German version can be added later
 * (CLAUDE.md section 9). Import from "@/content/strings" rather than this file.
 */
export const en = {
  brand: {
    name: "ONE·PAC",
    tagline: "Print your story",
    taglineAlt: "Wear your story",
  },
  a11y: {
    skipToContent: "Skip to content",
    mainNav: "Main",
    openMenu: "Open menu",
    closeMenu: "Close menu",
    home: "OnePac home",
  },
  nav: {
    shop: "Shop",
    themes: "Themes",
    studio: "Design your own",
    about: "About",
    cart: "Cart",
  },
  home: {
    heroTitle: "Print your story",
    heroBody: "Pick a design or create your own in our 3D studio. Printed on demand in Zürich.",
    ctaStudio: "Design your own",
    ctaShop: "Shop designs",
    comingSoon: "Our new shop is on its way.",
  },
  price: {
    from: "from",
    inclVat: "incl. VAT",
  },
  product: {
    noImage: "Image coming soon",
  },
  footer: {
    impressum: "Impressum",
    privacy: "Privacy",
    terms: "Terms",
    shippingReturns: "Shipping & returns",
    faq: "FAQ",
    contact: "Contact",
    legalHeading: "Legal",
    helpHeading: "Help",
    address: "Heinrichstrasse 75, 8005 Zürich, Switzerland",
  },
} as const;

export type Strings = typeof en;
