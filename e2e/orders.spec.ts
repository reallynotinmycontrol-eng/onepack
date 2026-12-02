import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { mails, placePaidOrder, signedInStaff } from "./support";

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];

test("staff take a paid order from Paid to Completed", async ({ page, request }, info) => {
  const customer = `board-${info.project.name}-${Date.now()}@example.com`;
  const number = await placePaidOrder(page, request, customer);
  await signedInStaff(page, `printer-${info.project.name}@onepac.test`, "Pia Printer", "PRODUCTION");

  // The new order waits in the Paid column.
  const paid = page.getByRole("region", { name: /^Paid/ });
  await expect(paid.getByRole("link", { name: number })).toBeVisible();
  const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  await paid.getByRole("link", { name: number }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(number);
  const items = page.getByRole("region", { name: "Items" });
  await expect(items.getByText("Lion Heart")).toBeVisible();
  await expect(items.getByText(/1 ×\s*T-shirt/i)).toBeVisible();
  await expect(page.getByRole("region", { name: "Delivery" }).locator("address")).toContainText(
    "Langstrasse 1",
  );
  // Production staff can't cancel or refund.
  const actions = page.getByRole("region", { name: "Change status" });
  await expect(actions.getByRole("button", { name: /Cancel order|refunded/ })).toHaveCount(0);
  const detailAxe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(detailAxe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  await actions.getByRole("button", { name: "Start printing" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("In print");

  await actions.getByLabel("Tracking number").fill("99.00.123456.78901234");
  await actions.getByRole("button", { name: /Mark shipped/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Shipped");
  await expect(page.getByRole("region", { name: "Delivery" })).toContainText("99.00.123456.78901234");

  // The customer gets the "on its way" email with the tracking number (once).
  await expect
    .poll(
      async () =>
        (await mails())
          .filter((m) => m.to === customer)
          .map((m) => m.subject)
          .sort(),
      {
        timeout: 15_000,
      },
    )
    .toEqual([`Your ONE·PAC order ${number}`, `Order ${number} is on its way`].sort());
  const shipped = (await mails()).find((m) => m.to === customer && m.subject.includes("on its way"))!;
  expect(shipped.text).toContain("99.00.123456.78901234");

  await page.getByLabel("Internal note (staff only)").fill("Customer asked for a gift bag");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Note saved." })).toBeVisible();

  await actions.getByRole("button", { name: "Mark completed" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Completed");
  await expect(actions.getByText("No further status changes.")).toBeVisible();
  const history = page.getByRole("region", { name: "History" });
  await expect(history.getByText(/Status → Completed/)).toContainText("by Pia Printer");

  // It leaves the board and shows under closed orders.
  await page.goto(`/admin?q=${number}`);
  await expect(page.getByRole("link", { name: number })).toHaveCount(0);
  await page.getByRole("link", { name: "Completed, cancelled & refunded" }).click();
  await expect(page.getByRole("link", { name: number })).toBeVisible();
});

test("the A4 job sheet lists what to print and where it goes", async ({ page, request }, info) => {
  const number = await placePaidOrder(page, request, `sheet-${info.project.name}-${Date.now()}@example.com`);
  await signedInStaff(page, `owner-sheet-${info.project.name}@onepac.test`, "Otto Owner", "OWNER");
  await page.goto(`/admin/orders/${number}`);

  // The owner may cancel (with a confirmation tick).
  const actions = page.getByRole("region", { name: "Change status" });
  await expect(actions.getByRole("button", { name: /Cancel order/ })).toBeVisible();

  await page.goto(`/admin/orders/${number}/sheet`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Job sheet ${number}`);
  await expect(page.getByRole("img", { name: "QR code linking to this order in the admin" })).toBeVisible();
  await expect(page.getByText(/1 ×\s*T-shirt/i)).toBeVisible();
  await expect(page.getByRole("region", { name: "Delivery" })).toContainText("8004 Zürich");
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "Print" })).toBeHidden();
  const pdf = info.project.name === "desktop" ? await page.pdf({ format: "A4" }) : null;
  if (pdf) expect(pdf.byteLength).toBeGreaterThan(1000);

  // Visitors can't open it.
  await page.context().clearCookies();
  await page.goto(`/admin/orders/${number}/sheet`);
  await expect(page).toHaveURL(/\/admin\/login$/);
});
