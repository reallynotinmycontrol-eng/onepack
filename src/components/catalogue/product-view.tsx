"use client";

import Link from "next/link";
import { useActionState, useId, useState } from "react";
import { addListingToCart, type CartActionState } from "@/app/cart/actions";
import { Button } from "@/components/ui/button";
import { ColourSwatches } from "@/components/ui/colour-swatches";
import { Price } from "@/components/ui/price";
import { t } from "@/content/strings";
import type { CatalogueImage } from "@/lib/catalogue/image";
import { cn } from "@/lib/cn";

export interface ProductViewProps {
  listingId: string;
  title: string;
  colours: { code: string; name: string; hex: string }[];
  sizes: string[];
  /** Prices are computed on the server; shown here, never sent back (the cart uses the variant id). */
  variants: { id: string; colourCode: string; sizeCode: string; priceRappen: number }[];
  price: { fromRappen: number; varies: boolean };
  images: (CatalogueImage & { colourCode: string | null })[];
}

/** Gallery + colour/size choice. The image follows the chosen colour when a photo for it exists. */
export function ProductView({ listingId, title, colours, sizes, variants, price, images }: ProductViewProps) {
  const [cartState, addToCart, adding] = useActionState<CartActionState, FormData>(addListingToCart, {
    ok: false,
  });
  const quantityId = useId();
  const [colour, setColour] = useState(colours[0]?.code ?? "");
  const [size, setSize] = useState<string | null>(null);
  const [manualImage, setManualImage] = useState<number | null>(null);
  const sizeName = useId();

  const colourImage = images.findIndex((i) => i.colourCode === colour);
  const active = manualImage ?? (colourImage >= 0 ? colourImage : 0);
  const variant = size ? variants.find((v) => v.colourCode === colour && v.sizeCode === size) : undefined;
  const sizeAvailable = (s: string) => variants.some((v) => v.colourCode === colour && v.sizeCode === s);

  const chooseColour = (code: string) => {
    setColour(code);
    setManualImage(null);
    if (size && !variants.some((v) => v.colourCode === code && v.sizeCode === size)) setSize(null);
  };

  return (
    <div className="grid gap-8 md:grid-cols-2 md:gap-12">
      <section aria-label={t.product.gallery} className="flex flex-col gap-3">
        <div className="rounded-card bg-surface-muted aspect-square overflow-hidden">
          {images[active] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={images[active].src}
              srcSet={images[active].srcSet}
              sizes="(min-width: 768px) 50vw, 100vw"
              alt={images[active].alt}
              fetchPriority="high"
              className="size-full object-cover"
            />
          ) : (
            <div className="text-fg-muted flex h-full items-center justify-center">{t.product.noImage}</div>
          )}
        </div>
        {images.length > 1 && (
          <ul className="flex flex-wrap gap-2">
            {images.map((img, i) => (
              <li key={img.src}>
                <button
                  type="button"
                  onClick={() => setManualImage(i)}
                  aria-pressed={i === active}
                  className={cn(
                    "rounded-control size-16 overflow-hidden border-2 border-transparent",
                    i === active && "border-primary",
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.thumbSrc ?? img.src} alt="" className="size-full object-cover" />
                  <span className="sr-only">{t.product.showImage(i + 1)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-4xl leading-tight">{title}</h1>
          <p className="text-primary mt-3 text-2xl" aria-live="polite">
            <Price
              rappen={variant?.priceRappen ?? price.fromRappen}
              from={!variant && price.varies}
              showVatNote
            />
          </p>
        </div>

        {/* Only ids and a quantity go to the server, which prices the line itself (rule 5.1). */}
        <form className="flex flex-col gap-6" action={addToCart}>
          <input type="hidden" name="listingId" value={listingId} />
          <input type="hidden" name="variantId" value={variant?.id ?? ""} />
          {colours.length > 0 && (
            <ColourSwatches
              name="colour"
              legend={`${t.product.colour}: ${colours.find((c) => c.code === colour)?.name ?? ""}`}
              colours={colours}
              value={colour}
              onValueChange={chooseColour}
            />
          )}

          <fieldset>
            <legend className="mb-2 text-sm font-semibold">{t.product.size}</legend>
            <div className="flex flex-wrap gap-2">
              {sizes.map((s) => {
                const available = sizeAvailable(s);
                return (
                  <label
                    key={s}
                    className={cn("relative", available ? "cursor-pointer" : "cursor-not-allowed")}
                  >
                    <input
                      type="radio"
                      name={sizeName}
                      value={s}
                      checked={size === s}
                      disabled={!available}
                      onChange={() => setSize(s)}
                      className="peer sr-only"
                    />
                    <span
                      className={cn(
                        "rounded-control border-border-strong flex h-11 min-w-14 items-center justify-center border-2 px-3 font-semibold",
                        "peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-fg",
                        "peer-focus-visible:outline-focus peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2",
                        "peer-disabled:line-through peer-disabled:opacity-40",
                      )}
                    >
                      {s}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="flex flex-wrap items-end gap-3">
            <label htmlFor={quantityId} className="flex flex-col gap-1 text-sm font-semibold">
              {t.cart.quantity}
              <select
                id={quantityId}
                name="quantity"
                defaultValue="1"
                className="rounded-control border-border-strong bg-surface h-13 border px-3 font-normal"
              >
                {Array.from({ length: 10 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit" size="lg" className="flex-1" disabled={!variant || adding}>
              {variant ? t.product.addToCart : t.product.chooseSize}
            </Button>
          </div>
          <p
            role="status"
            className={cn("text-sm", cartState.ok ? "text-success font-semibold" : "text-danger")}
          >
            {cartState.message}{" "}
            {cartState.ok && (
              <Link href="/cart" className="text-primary underline underline-offset-4">
                {t.cart.viewCart}
              </Link>
            )}
          </p>
        </form>
      </div>
    </div>
  );
}
