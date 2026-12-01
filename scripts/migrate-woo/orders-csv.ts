import { decodeEntities } from "./text";
import type { WooOrder } from "./woo-schema";

/**
 * Past orders are archived as CSV only (CLAUDE.md section 7), not imported.
 * The file contains personal data: it is written under data/ (git-ignored).
 */
export function ordersToCsv(orders: readonly WooOrder[]): string {
  const header = [
    "number",
    "date",
    "status",
    "currency",
    "total",
    "name",
    "email",
    "city",
    "country",
    "items",
  ];
  const rows = [...orders]
    .sort((a, b) => a.date_created.localeCompare(b.date_created))
    .map((o) => [
      o.number,
      o.date_created,
      o.status,
      o.currency,
      o.total,
      `${o.billing.first_name ?? ""} ${o.billing.last_name ?? ""}`.trim(),
      o.billing.email ?? "",
      o.billing.city ?? "",
      o.billing.country ?? "",
      o.line_items
        .map(
          (li) => `${li.quantity}× ${decodeEntities(li.name)}${li.sku ? ` (${li.sku})` : ""} = ${li.total}`,
        )
        .join("; "),
    ]);
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

function csvCell(value: string): string {
  // Neutralise spreadsheet formulas (CSV injection) and quote when needed.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
