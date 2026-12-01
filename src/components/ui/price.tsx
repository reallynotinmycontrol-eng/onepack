import { t } from "@/content/strings";
import { cn } from "@/lib/cn";
import { formatChf } from "@/lib/money";

/**
 * A price in CHF. Prices are always VAT-inclusive (CLAUDE.md rule 5.4).
 * Pass an amount computed on the server; never compute prices in the browser.
 */
export function Price({
  rappen,
  showVatNote = false,
  from = false,
  className,
}: {
  rappen: number;
  showVatNote?: boolean;
  /** Prefix with "from", for listings whose price varies by size. */
  from?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("font-semibold tabular-nums", className)}>
      {from && <span className="font-normal">{t.price.from} </span>}
      {formatChf(rappen)}
      {showVatNote && <span className="text-fg-muted ml-1 text-sm font-normal">{t.price.inclVat}</span>}
    </span>
  );
}
