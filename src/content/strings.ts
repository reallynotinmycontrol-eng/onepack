import { en } from "./strings.en";

// v1 is English only. Swap this for a locale lookup when German is added.
export const t = en;

// Legal texts (Impressum, privacy, terms) live in their own file for OnePac's review.
export { legal, operator } from "./legal.en";
export type { LegalDocument, LegalSection } from "./legal.en";
