import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { ProductCard } from "@/components/product-card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { ColourSwatches } from "@/components/ui/colour-swatches";
import { Container } from "@/components/ui/container";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Price } from "@/components/ui/price";

export const metadata: Metadata = {
  title: "Style guide",
  robots: { index: false, follow: false },
};

const colourTokens = [
  "bg",
  "surface",
  "surface-muted",
  "border",
  "border-strong",
  "fg",
  "fg-muted",
  "primary",
  "primary-hover",
  "primary-fg",
  "primary-soft",
  "success",
  "success-soft",
  "warning",
  "warning-soft",
  "danger",
  "danger-soft",
  "focus",
];

// Sample data only; the real garment colours come from the database.
const garmentColours = [
  { code: "BLACK", name: "Black", hex: "#111111" },
  { code: "BLUE", name: "Blue", hex: "#1F3A93" },
  { code: "GREEN", name: "Green", hex: "#1E5631" },
  { code: "RED", name: "Red", hex: "#B3261E" },
  { code: "WHITE", name: "White", hex: "#FFFFFF" },
  { code: "YELLOW", name: "Yellow", hex: "#F5C518" },
];

/**
 * Living style guide for the design system (module 2). Hidden in production
 * unless ENABLE_STYLEGUIDE=true (e.g. on staging for the client review).
 */
export default function StyleGuidePage() {
  return (
    <Suspense>
      <StyleGuide />
    </Suspense>
  );
}

async function StyleGuide() {
  await connection(); // read the flag at request time, not at build time
  if (process.env.NODE_ENV === "production" && process.env.ENABLE_STYLEGUIDE !== "true") notFound();

  return (
    <Container className="flex flex-col gap-16 py-12">
      <header>
        <h1 className="text-4xl">Style guide</h1>
        <p className="text-fg-muted mt-2">
          Tokens and components for the OnePac shop. Values are provisional until the brand colours and fonts
          are confirmed.
        </p>
      </header>

      <Section title="Colour tokens">
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {colourTokens.map((name) => (
            <li key={name} className="flex flex-col gap-2">
              <span
                aria-hidden="true"
                className="rounded-control border-border h-16 border"
                style={{ backgroundColor: `var(--color-${name})` }}
              />
              <code className="text-xs">{name}</code>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Typography">
        <div className="flex flex-col gap-3">
          <p className="font-display text-primary text-5xl">Print your story</p>
          <p className="font-display text-primary text-3xl">Wear your story</p>
          <p className="text-xl font-semibold">Section heading in the body font</p>
          <p className="max-w-prose">
            Body text. Every T-shirt is printed on demand in our Zürich studio, so nothing is made until you
            order it.
          </p>
          <p className="text-fg-muted text-sm">Small, muted text for hints and secondary details.</p>
        </div>
      </Section>

      <Section title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Add to cart</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Delete layer</Button>
          <Button disabled>Disabled</Button>
          <ButtonLink href="/studio" variant="secondary">
            Link styled as button
          </ButtonLink>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button size="sm">Small</Button>
          <Button size="md">Medium</Button>
          <Button size="lg">Large</Button>
        </div>
      </Section>

      <Section title="Prices and badges">
        <div className="flex flex-wrap items-center gap-6">
          <Price rappen={4999} className="text-primary text-2xl" showVatNote />
          <Price rappen={3500} from />
          <Badge>Neutral</Badge>
          <Badge tone="brand">New</Badge>
          <Badge tone="success">Paid</Badge>
          <Badge tone="warning">Low DPI</Badge>
          <Badge tone="danger">Cancelled</Badge>
        </div>
      </Section>

      <Section title="Alerts (studio DPI messages)">
        <div className="flex max-w-xl flex-col gap-3">
          <Alert tone="success" title="Great quality">
            312 DPI at this size. It will print sharp.
          </Alert>
          <Alert tone="warning" title="Okay quality">
            186 DPI at this size. It may look slightly soft. Make it smaller or upload a larger file.
          </Alert>
          <Alert tone="danger" title="Too low for a sharp print">
            94 DPI at this size. Upload a larger image or tick “I accept a blurry print”.
          </Alert>
          <Alert title="Info">Your design is saved with your cart.</Alert>
        </div>
      </Section>

      <Section title="Form fields">
        <form className="grid max-w-xl gap-5">
          <Field id="sg-email" label="Email" hint="We send your order confirmation here." required>
            {(a) => <Input type="email" autoComplete="email" {...a} />}
          </Field>
          <Field id="sg-postcode" label="Postcode" error="Enter a 4-digit Swiss postcode.">
            {(a) => <Input inputMode="numeric" defaultValue="80" {...a} />}
          </Field>
          <Field id="sg-country" label="Country">
            {(a) => (
              <Select defaultValue="CH" {...a}>
                <option value="CH">Switzerland</option>
                <option value="DE">Germany</option>
                <option value="AT">Austria</option>
              </Select>
            )}
          </Field>
          <Field id="sg-note" label="Note for the print shop">
            {(a) => <Textarea {...a} />}
          </Field>
          <Checkbox name="terms" label="I accept the terms and conditions." />
          <ColourSwatches name="colour" legend="Colour" colours={garmentColours} defaultValue="BLACK" />
        </form>
      </Section>

      <Section title="Product cards">
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {["Afro Pride", "Lion Heart", "Zürich Skyline", "Wild Fox"].map((title) => (
            <li key={title}>
              <ProductCard href="/styleguide" title={title} garmentName="T-Shirt" priceRappen={4999} />
            </li>
          ))}
        </ul>
      </Section>
    </Container>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`sg-${title}`}>
      <h2 id={`sg-${title}`} className="border-border mb-6 border-b pb-2 text-2xl">
        {title}
      </h2>
      {children}
    </section>
  );
}
