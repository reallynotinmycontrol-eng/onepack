import { describe, expect, it } from "vitest";
import { ordersToCsv } from "../orders-csv";
import { wooOrder } from "../woo-schema";

const order = (
  n: string,
  date: string,
  name: string,
  items: { name: string; quantity: number; total: string }[],
) =>
  wooOrder.parse({
    id: Number(n),
    number: n,
    status: "completed",
    date_created: date,
    currency: "CHF",
    total: "49.99",
    billing: { first_name: name, last_name: "Muster", email: "a@example.com", city: "Zürich", country: "CH" },
    line_items: items,
  });

describe("ordersToCsv", () => {
  it("writes one row per order, oldest first, with quoting and decoded names", () => {
    const csv = ordersToCsv([
      order("2", "2025-02-01T10:00:00", "Bea", [{ name: "Rock &#038; Roll", quantity: 1, total: "49.99" }]),
      order("1", "2025-01-01T10:00:00", 'Al "AJ"', [
        { name: "Afro Pride, Black", quantity: 2, total: "99.98" },
        { name: "Cap", quantity: 1, total: "35.00" },
      ]),
    ]);
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toBe("number,date,status,currency,total,name,email,city,country,items");
    expect(lines[1]).toBe(
      '1,2025-01-01T10:00:00,completed,CHF,49.99,"Al ""AJ"" Muster",a@example.com,Zürich,CH,"2× Afro Pride, Black = 99.98; 1× Cap = 35.00"',
    );
    expect(lines[2]).toContain("1× Rock & Roll = 49.99");
  });

  it("neutralises spreadsheet formulas", () => {
    const csv = ordersToCsv([order("3", "2025-03-01", "=HYPERLINK(1)", [])]);
    expect(csv).toContain("'=HYPERLINK(1) Muster");
  });
});
