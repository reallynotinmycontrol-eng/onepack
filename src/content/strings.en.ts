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
    moreStyles: (n: number) => `+${n} more ${n === 1 ? "style" : "styles"}`,
    colour: "Colour",
    size: "Size",
    addToCart: "Add to cart",
    cartComingSoon: "Ordering opens soon. The cart is being built.",
    chooseSize: "Choose a size",
    alsoAvailable: "Also available as",
    designNumber: (n: number) => `Design no. ${String(n).padStart(3, "0")}`,
    printedInZurich: "Printed on demand in our Zürich studio.",
    shippingFrom: (price: string) => `Shipping in Switzerland from ${price}.`,
    pickup: "Free pickup in Zürich.",
    details: "Details",
    gallery: "Product images",
    showImage: (n: number) => `Show image ${n}`,
  },
  catalogue: {
    breadcrumb: "Breadcrumb",
    home: "Home",
    shopTitle: "Shop",
    shopIntro: "Every design, printed on demand in Zürich. Pick a style, a colour and a size.",
    allStyles: "All styles",
    allThemes: "All themes",
    filterByTheme: "Filter by theme",
    filterByStyle: "Filter by style",
    sortBy: "Sort by",
    sorts: {
      newest: "Newest",
      name: "Name",
      "price-asc": "Price: low to high",
      "price-desc": "Price: high to low",
    },
    results: (n: number) => `${n} ${n === 1 ? "design" : "designs"}`,
    empty: "Nothing here yet. Check back soon.",
    pagination: "Pagination",
    previous: "Previous",
    next: "Next",
    pageOf: (page: number, count: number) => `Page ${page} of ${count}`,
    loading: "Loading designs…",
    themesTitle: "Themes",
    themesIntro: "Browse designs by theme.",
    themeDesigns: (n: number) => `${n} ${n === 1 ? "design" : "designs"}`,
    garmentIntro: (name: string) => `All designs available as ${name.toLowerCase()}.`,
    notFoundTitle: "We couldn't find that",
    notFoundBody: "The page may have moved, or the design is no longer available.",
    backToShop: "Back to the shop",
  },
  homeSections: {
    newest: "New designs",
    themes: "Shop by theme",
    viewAll: "View all designs",
    studioTitle: "Your idea, your shirt",
    studioBody: "Upload a logo or photo, add text, and see it on a T-shirt in 3D before you order.",
  },
  pages: {
    about: {
      title: "About ONE·PAC",
      // TODO(onepac): replace with OnePac's own story.
      body: [
        "ONE·PAC is a print-on-demand clothing studio in Zürich. Every piece is printed when you order it, so nothing is mass-produced and nothing goes to waste.",
        "Choose one of our designs, or make your own in the 3D studio: upload a logo or photo, add text, and see it on the shirt before you order.",
        "You are welcome to visit us at Heinrichstrasse 75 in Zürich and pick up your order in person.",
      ],
    },
    contact: {
      title: "Contact",
      intro: "Questions about an order, a custom design or a bulk order? Get in touch.",
      addressLabel: "Studio and pickup",
      emailLabel: "Email",
      phoneLabel: "Phone",
      // TODO(onepac): business email and phone (replace the current Yahoo address).
      email: "hello@onepac.shop",
      phone: null as string | null,
      // TODO(onepac): opening hours for pickups. Hidden while null.
      hours: null as string | null,
    },
    faq: {
      title: "Frequently asked questions",
      // TODO(onepac): review and extend.
      items: [
        {
          q: "How long does it take?",
          a: "Every order is printed on demand. Most orders are printed within 2–3 working days, then shipped. Delivery times per country are on the shipping page.",
        },
        {
          q: "Can I pick up my order?",
          a: "Yes. Choose “Pickup in Zürich” at checkout and we email you when it's ready at Heinrichstrasse 75, 8005 Zürich.",
        },
        {
          q: "Which printing method do you use?",
          a: "Direct-to-garment (DTG) and direct-to-film (DTF) printing, depending on the garment and colour.",
        },
        {
          q: "Can I print my own design?",
          a: "Yes. Open the 3D studio, upload your image or add text, and place it on the front and back. We check the resolution and tell you if the print might look blurry.",
        },
        {
          q: "How do I wash my shirt?",
          a: "Wash inside out at 30 °C, don't tumble dry, and iron on the reverse side. The print stays sharp much longer.",
        },
        {
          q: "Which payment methods do you accept?",
          a: "Card, TWINT, Apple Pay, Google Pay and PayPal.",
        },
      ],
    },
    shipping: {
      title: "Shipping & returns",
      intro: "All prices include VAT. Shipping is added at checkout and shown before you pay.",
      ratesCaption: "Shipping rates by destination",
      zone: "Destination",
      method: "Method",
      price: "Price",
      delivery: "Delivery",
      days: (d: string) => `${d} working days`,
      free: "Free",
      freeFrom: (price: string) => `free from ${price}`,
      returnsTitle: "Returns",
      // TODO(onepac): confirm the returns policy and legal wording.
      returns: [
        "Because every item is printed to order, personalised designs from the 3D studio can't be returned unless they arrive faulty.",
        "Designs from our shop can be returned unworn within 14 days of delivery. Contact us first and we'll tell you how to send it back.",
        "If something arrives damaged or misprinted, email us a photo within 14 days and we'll reprint it or refund you.",
      ],
    },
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
