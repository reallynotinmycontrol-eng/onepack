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
  home: {
    comingSoon: "Our new shop is on its way.",
  },
  footer: {
    impressum: "Impressum",
    privacy: "Privacy",
    terms: "Terms",
    shippingReturns: "Shipping & returns",
    address: "Heinrichstrasse 75, 8005 Zürich, Switzerland",
  },
} as const;

export type Strings = typeof en;
