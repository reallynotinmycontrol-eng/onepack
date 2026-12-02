import Link from "next/link";
import { t } from "@/content/strings";
import { cartItemCount } from "@/lib/cart/session";

export function CartLink({ count }: { count: number }) {
  return (
    <Link
      href="/cart"
      aria-label={t.cart.linkLabel(count)}
      className="text-primary hover:bg-primary-soft relative inline-flex size-11 items-center justify-center rounded-full"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="size-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path d="M6 7h12l-1 13H7L6 7z" strokeLinejoin="round" />
        <path d="M9 7a3 3 0 016 0" />
      </svg>
      {count > 0 && (
        <span
          aria-hidden="true"
          className="bg-primary text-primary-fg absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-semibold"
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}

/** Reads the cart cookie at request time; wrapped in Suspense so pages stay prerendered. */
export async function CartCount() {
  return <CartLink count={await cartItemCount()} />;
}
