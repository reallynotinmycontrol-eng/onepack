/**
 * Legal pages (Impressum, privacy policy, terms). One file, so OnePac's final texts, or a
 * German version later, replace this content without touching the pages.
 *
 * TODO(onepac): these are DRAFTS written from how the shop actually works (processors,
 * cookies, retention). OnePac (or their lawyer) must review and confirm them before launch;
 * set `draft: false` on each document once confirmed. Fill every `TODO(onepac)` value.
 */

export interface LegalSection {
  heading: string;
  paragraphs?: string[];
  list?: string[];
}

export interface LegalDocument {
  title: string;
  /** Shown as "Last updated". */
  updated: string;
  /** While true, the page shows a notice that the text is not final. */
  draft: boolean;
  intro?: string;
  sections: LegalSection[];
}

/** Who runs the shop. Used by the Impressum, the privacy policy and the terms. */
export const operator = {
  // TODO(onepac): legal name and form exactly as registered (e.g. "OnePac, Inhaber Max Muster"
  // for a sole proprietorship, or "OnePac GmbH").
  legalName: "OnePac",
  // TODO(onepac): person responsible for the content of this website.
  responsible: null as string | null,
  street: "Heinrichstrasse 75",
  postcode: "8005",
  city: "Zürich",
  country: "Switzerland",
  // TODO(onepac): business email for the Impressum (replace the current Yahoo address).
  email: "hello@onepac.shop",
  // TODO(onepac): business phone (optional in Switzerland, recommended).
  phone: null as string | null,
  // TODO(onepac): UID (CHE-xxx.xxx.xxx) and commercial register entry, if registered.
  uid: null as string | null,
  commercialRegister: null as string | null,
};

export const legal = {
  draftNotice: "Draft: this text has not been confirmed by OnePac yet and may change before the shop opens.",
  updatedLabel: "Last updated",

  impressum: {
    title: "Impressum",
    updated: "2 December 2026",
    draft: true,
    sections: [],
  } satisfies LegalDocument,

  impressumLabels: {
    operator: "Operator of this website",
    responsible: "Responsible for the content",
    contact: "Contact",
    email: "Email",
    phone: "Phone",
    uid: "Company ID (UID)",
    vat: "VAT number",
    register: "Commercial register",
    disclaimerHeading: "Liability for links",
    disclaimer:
      "We check external links carefully but are not responsible for the content of linked websites. Their operators are solely responsible for them.",
    copyrightHeading: "Copyright",
    copyright:
      "The designs, images and texts on this website belong to OnePac or their creators. Using them without written permission is not allowed.",
  },

  privacy: {
    title: "Privacy policy",
    updated: "2 December 2026",
    draft: true,
    intro:
      "This policy explains which personal data we process when you visit onepac.shop, design a product or place an order, why we do it, and what your rights are. It follows the Swiss Federal Act on Data Protection (FADP) and, where it applies to customers in the EU, the GDPR.",
    sections: [
      {
        heading: "Who is responsible",
        paragraphs: [
          "OnePac, Heinrichstrasse 75, 8005 Zürich, Switzerland, is responsible for processing your data. For anything about your data, write to us at the email address in the Impressum.",
        ],
      },
      {
        heading: "What we process and why",
        list: [
          "Orders: your name, email address, phone number if you give one, delivery address, the items you ordered and the order history. We need these to make, send and invoice your order and to answer your questions (contract).",
          "Your designs: images you upload and the texts and layouts you create in the studio, with preview pictures. We use them only to print your order and show it to you. Our staff check uploaded images before printing.",
          "Payment: you pay on Stripe's payment page. We never see your card or account details; Stripe tells us only that the payment succeeded and the payment method.",
          "Emails: we send your order confirmation and status updates (for example 'shipped'). We don't send newsletters.",
          "Website visits: our server and our network provider process technical data such as your IP address, browser and the pages requested, to deliver the website and protect it from attacks. Server logs are overwritten automatically after a short time (they are limited in size).",
          "Statistics: we count visits with Plausible Analytics, which uses no cookies and stores no IP addresses or personal profiles.",
          "Error reports: if the website fails, technical details of the error are sent to our error-monitoring service so we can fix it. We remove personal data from these reports where we can.",
        ],
      },
      {
        heading: "Cookies",
        paragraphs: [
          "We use one cookie for customers: 'op_cart' remembers your shopping cart for 30 days. It is needed for the shop to work, so we don't ask for consent. We don't use advertising or tracking cookies. Staff who sign in to our admin area get a separate sign-in cookie.",
        ],
      },
      {
        heading: "Who else receives data",
        paragraphs: [
          "We work with these service providers, who process data only on our behalf and under contract:",
        ],
        list: [
          "Hostinger (server hosting, EU data centre). TODO(onepac): confirm the data centre location.",
          "Cloudflare (network, protection against attacks, and file storage for designs and images).",
          "Stripe (payments).",
          "Resend (sending order emails).",
          "Plausible Analytics (visit statistics, EU).",
          "Sentry (error monitoring).",
          "Shipping companies receive your name and delivery address to deliver your parcel. TODO(onepac): name the carrier(s).",
        ],
      },
      {
        heading: "Data abroad",
        paragraphs: [
          "Some providers (Cloudflare, Stripe, Resend, Sentry) are based in the USA or may process data there. We transfer data abroad only to countries with adequate protection or with the safeguards the law requires, such as the Swiss-US Data Privacy Framework or the EU standard contractual clauses.",
        ],
      },
      {
        heading: "How long we keep data",
        list: [
          "Orders and invoices: 10 years, as Swiss accounting law requires.",
          "Designs in an order: as long as the order is kept.",
          "Designs that were never ordered: deleted automatically after 30 days.",
          "Uploaded images that were never used in a design: deleted automatically after 48 hours.",
          "Shopping carts: deleted 30 days after the last change.",
        ],
      },
      {
        heading: "Your rights",
        paragraphs: [
          "You can ask what data we hold about you, have it corrected or deleted, receive it in a common format, and object to its processing, unless we must keep it by law (for example invoices). Write to us at the address in the Impressum. You can also complain to the Federal Data Protection and Information Commissioner (FDPIC, www.edoeb.admin.ch) or, in the EU, to your local data protection authority.",
        ],
      },
      {
        heading: "Changes",
        paragraphs: [
          "We update this policy when our shop or the law changes. The version on this page applies.",
        ],
      },
    ],
  } satisfies LegalDocument,

  terms: {
    title: "Terms and conditions",
    updated: "2 December 2026",
    draft: true,
    intro:
      "These terms apply to all orders placed on onepac.shop. Please read them before you order; at checkout you confirm that you accept them.",
    sections: [
      {
        heading: "1. Who we are",
        paragraphs: [
          "The shop is run by OnePac, Heinrichstrasse 75, 8005 Zürich, Switzerland (details in the Impressum).",
        ],
      },
      {
        heading: "2. Your order and the contract",
        paragraphs: [
          "You can review and change your cart before you pay. The contract is concluded when your payment succeeds; you then receive an order confirmation by email.",
          "We may cancel an order and refund the full amount if a design breaks these terms (see section 5) or if we can't make it, for example because a garment is no longer available.",
        ],
      },
      {
        heading: "3. Prices and payment",
        paragraphs: [
          "All prices are in Swiss francs (CHF) and include VAT where it applies. Shipping costs are shown in the cart before you pay.",
          "You can pay by card, TWINT, Apple Pay, Google Pay or PayPal. Payment is handled by Stripe.",
        ],
      },
      {
        heading: "4. Printing on demand",
        paragraphs: [
          "Every item is printed after you order it. Colours on screen and in the 3D preview can differ slightly from the printed garment. Small differences in print position (up to about 1 cm) are normal for hand-loaded printing and are not a defect.",
          "If you upload an image with low resolution, the studio warns you. If you confirm that you accept a blurry print, a blurry result is not a defect.",
        ],
      },
      {
        heading: "5. Your own designs",
        paragraphs: [
          "You confirm that you have the right to use every image, logo and text you upload, and that your design doesn't infringe anyone's copyright, trademark or personal rights. If it does, you are responsible for any claims and costs that result.",
          "We don't print content that is illegal, racist, pornographic, violent or otherwise offensive, or that infringes third-party rights. We may refuse or cancel such orders and refund you.",
          "We use your design only to make your order. We don't sell it or use it for anything else.",
        ],
      },
      {
        heading: "6. Delivery and pickup",
        paragraphs: [
          "Delivery times and shipping costs per country are on the Shipping & returns page. Times are estimates. You can also pick up your order free of charge at our studio in Zürich; we email you when it's ready.",
          "TODO(onepac): customs duties and import VAT for deliveries outside Switzerland: who pays them.",
        ],
      },
      {
        heading: "7. Returns and faulty items",
        paragraphs: [
          "Personalised items (designs from the studio) are made for you and can't be returned unless they are faulty. Designs from our shop can be returned unworn within 14 days of delivery; contact us first. Details are on the Shipping & returns page.",
          "If an item is faulty or misprinted, tell us within 14 days of delivery with a photo. We reprint it or refund you.",
        ],
      },
      {
        heading: "8. Liability",
        paragraphs: [
          "We are liable for intent and gross negligence. Liability for slight negligence is excluded as far as the law allows. Mandatory liability under the Product Liability Act is not affected.",
        ],
      },
      {
        heading: "9. Law and court",
        paragraphs: [
          "Swiss law applies. The courts of Zürich have jurisdiction, unless mandatory consumer law gives you the right to sue at your place of residence.",
        ],
      },
    ],
  } satisfies LegalDocument,
};
