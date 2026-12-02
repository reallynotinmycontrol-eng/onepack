import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { removeItem, setDelivery, updateQuantity } from "./actions";
import { Breadcrumbs } from "@/components/catalogue/breadcrumbs";
import { CatalogueImg } from "@/components/catalogue/catalogue-img";
import { AutoSubmitRadio, AutoSubmitSelect } from "@/components/cart/auto-submit";
import { Alert } from "@/components/ui/alert";
import { Button, ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { Checkbox } from "@/components/ui/field";
import { t } from "@/content/strings";
import { deliveryCountries, MAX_QUANTITY, priceCart, type PricedCart } from "@/lib/cart/pricing";
import { currentCartId } from "@/lib/cart/session";
import { db } from "@/lib/db";
import { formatChf } from "@/lib/money";

export const metadata: Metadata = { title: t.cart.title, robots: { index: false } };

export default function CartPage() {
  return (
    <Container className="py-10">
      <Breadcrumbs items={[{ href: "/", label: t.catalogue.home }, { label: t.cart.title }]} />
      <h1 className="mt-4 text-4xl">{t.cart.title}</h1>
      <Suspense fallback={<p className="text-fg-muted mt-8">{t.catalogue.loading}</p>}>
        <CartContents />
      </Suspense>
    </Container>
  );
}

const countryName = new Intl.DisplayNames(["en"], { type: "region" });

async function CartContents() {
  const cartId = await currentCartId();
  const cart = cartId ? await priceCart(db, cartId) : null;
  if (!cart || (cart.lines.length === 0 && cart.unavailable.length === 0)) {
    return (
      <div className="mt-8 flex flex-col items-start gap-4">
        <p className="text-lg">{t.cart.empty}</p>
        <ButtonLink href="/shop">{t.cart.keepShopping}</ButtonLink>
      </div>
    );
  }
  const countries = (await deliveryCountries(db))
    .map((code) => ({ code, name: countryName.of(code) ?? code }))
    .sort((a, b) => (a.code === "CH" ? -1 : b.code === "CH" ? 1 : a.name.localeCompare(b.name, "en")));

  return (
    <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="flex flex-col gap-6">
        {cart.unavailable.length > 0 && (
          <Alert tone="warning">{t.cart.unavailable(cart.unavailable.map((u) => u.title).join(", "))}</Alert>
        )}
        <ul aria-label={t.cart.items} className="divide-border border-border flex flex-col divide-y border-y">
          {cart.lines.map((line) => (
            <CartLine key={line.itemId} line={line} />
          ))}
        </ul>
        <DeliveryForm cart={cart} countries={countries} />
      </div>
      <Summary cart={cart} />
    </div>
  );
}

function CartLine({ line }: { line: PricedCart["lines"][number] }) {
  const quantityId = `qty-${line.itemId}`;
  return (
    <li className="flex gap-4 py-4">
      <div className="rounded-control bg-surface-muted size-24 shrink-0 overflow-hidden">
        {line.image && <CatalogueImg image={line.image} sizes="96px" />}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 className="text-fg font-sans text-base font-semibold">
          {line.href ? (
            <Link href={line.href} className="underline-offset-4 hover:underline">
              {line.title}
            </Link>
          ) : (
            line.title
          )}
        </h2>
        <p className="text-fg-muted text-sm">
          {line.garmentName} · {line.colourName} · {line.sizeCode}
        </p>
        <p className="text-fg-muted text-sm">
          {t.cart.each(formatChf(line.unitPriceRappen + line.surchargeRappen))}
          {line.surchargeRappen > 0 && <> ({t.cart.secondSide(formatChf(line.surchargeRappen))})</>}
        </p>
        {line.lowDpi && <p className="text-warning text-sm">{t.cart.lowDpi}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <form action={updateQuantity} className="flex items-center gap-2">
            <input type="hidden" name="itemId" value={line.itemId} />
            <label htmlFor={quantityId} className="text-sm">
              {t.cart.quantity}
            </label>
            <AutoSubmitSelect
              id={quantityId}
              name="quantity"
              defaultValue={String(line.quantity)}
              className="rounded-control border-border-strong bg-surface h-9 border px-2"
            >
              {Array.from({ length: Math.max(10, line.quantity) }, (_, i) => i + 1)
                .filter((n) => n <= MAX_QUANTITY)
                .map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
            </AutoSubmitSelect>
            <noscript>
              <Button type="submit" size="sm" variant="ghost">
                {t.cart.update}
              </Button>
            </noscript>
          </form>
          <form action={removeItem}>
            <input type="hidden" name="itemId" value={line.itemId} />
            <Button type="submit" size="sm" variant="ghost" aria-label={t.cart.removeItem(line.title)}>
              {t.cart.remove}
            </Button>
          </form>
        </div>
      </div>
      <p className="shrink-0 font-semibold tabular-nums">{formatChf(line.lineTotalRappen)}</p>
    </li>
  );
}

function DeliveryForm({
  cart,
  countries,
}: {
  cart: PricedCart;
  countries: { code: string; name: string }[];
}) {
  return (
    <section aria-labelledby="delivery-heading" className="rounded-card bg-surface shadow-card p-4">
      <h2 id="delivery-heading" className="text-xl">
        {t.cart.delivery}
      </h2>
      <form action={setDelivery} className="mt-3 flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t.cart.country}
          <AutoSubmitSelect
            name="country"
            defaultValue={cart.country}
            className="rounded-control border-border-strong bg-bg h-11 border px-3 font-normal"
          >
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </AutoSubmitSelect>
        </label>
        {cart.shippingOptions.length === 0 ? (
          <Alert tone="warning">{t.cart.noShipping}</Alert>
        ) : (
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">{t.cart.method}</legend>
            <div className="flex flex-col gap-2">
              {cart.shippingOptions.map((o) => (
                <label
                  key={o.id}
                  className="rounded-control border-border has-checked:border-primary has-checked:bg-primary-soft flex cursor-pointer items-center gap-3 border p-3"
                >
                  <AutoSubmitRadio
                    name="shippingRateId"
                    value={o.id}
                    defaultChecked={o.id === cart.shipping?.id}
                    className="accent-primary size-4"
                  />
                  <span className="flex-1">
                    <span className="font-semibold">{o.name}</span>
                    {o.days && <span className="text-fg-muted block text-sm">{t.cart.days(o.days)}</span>}
                  </span>
                  <span className="tabular-nums">
                    {o.priceRappen === 0 ? t.cart.free : formatChf(o.priceRappen)}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <noscript>
          <Button type="submit" variant="secondary">
            {t.cart.updateDelivery}
          </Button>
        </noscript>
      </form>
    </section>
  );
}

function Summary({ cart }: { cart: PricedCart }) {
  const rate = `${(cart.vat.rateBasisPoints / 100).toFixed(1)}%`;
  return (
    <aside
      aria-labelledby="summary-heading"
      className="rounded-card bg-surface shadow-card h-fit p-4 lg:sticky lg:top-4"
    >
      <h2 id="summary-heading" className="text-xl">
        {t.cart.summary}
      </h2>
      <dl className="mt-3 flex flex-col gap-1">
        <div className="flex justify-between">
          <dt>{t.cart.subtotal}</dt>
          <dd className="tabular-nums">{formatChf(cart.subtotalRappen)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>
            {t.cart.shipping}
            {cart.shipping && <span className="text-fg-muted block text-sm">{cart.shipping.name}</span>}
          </dt>
          <dd className="tabular-nums">
            {cart.shipping
              ? cart.shipping.priceRappen === 0
                ? t.cart.free
                : formatChf(cart.shipping.priceRappen)
              : "—"}
          </dd>
        </div>
        <div className="border-border mt-2 flex justify-between border-t pt-2 text-lg font-semibold">
          <dt>{t.cart.total}</dt>
          <dd className="text-primary tabular-nums">{formatChf(cart.totalRappen)}</dd>
        </div>
      </dl>
      <p className="text-fg-muted mt-1 text-sm">
        {cart.vat.registered
          ? t.cart.vatIncluded(rate, formatChf(cart.vat.includedRappen))
          : t.cart.pricesInclVat}
      </p>
      {/* TODO(checkout step): post to the checkout action, which re-prices the cart and creates the Stripe session. */}
      <form className="mt-4 flex flex-col gap-3">
        <Checkbox
          name="terms"
          required
          label={
            <>
              {t.cart.terms}{" "}
              <Link href="/terms" className="text-primary font-semibold underline underline-offset-4">
                {t.cart.termsLink}
              </Link>
              .
            </>
          }
        />
        <Button type="submit" size="lg" disabled aria-describedby="checkout-note">
          {t.cart.checkout}
        </Button>
        <p id="checkout-note" className="text-fg-muted text-sm">
          {t.cart.checkoutSoon}
        </p>
      </form>
    </aside>
  );
}
