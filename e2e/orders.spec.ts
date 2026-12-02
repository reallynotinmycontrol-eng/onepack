import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { mails, payForCart, placePaidOrder, signedInStaff } from "./support";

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

test("a studio design gets print files after payment, downloadable by staff", async ({
  page,
  request,
}, info) => {
  test.skip(info.project.name !== "desktop", "one browser is enough: the render is the same");
  test.setTimeout(90_000);
  // Front: a WebP upload + text; back: text. One order, two print files.
  await page.goto("/studio");
  await expect(page.locator("canvas[data-side=FRONT]")).toBeAttached();
  const webp = await sharp({ create: { width: 1200, height: 1200, channels: 4, background: "#d06a34" } })
    .webp()
    .toBuffer();
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "logo.webp", mimeType: "image/webp", buffer: webp });
  const layers = page.locator("section[aria-labelledby=layers-heading]");
  await expect(layers.getByText(/\d+ DPI/)).toBeVisible();
  await expect(layers.getByText("Uploading…")).toBeHidden();
  await page.getByRole("button", { name: "Add text" }).click();
  await page.getByLabel("Text", { exact: true }).fill("Wear your story");
  await page.getByRole("tab", { name: /Back/ }).click();
  await expect(page.locator("canvas[data-side=BACK]")).toBeVisible();
  await page.getByRole("button", { name: "Add text" }).click();
  await page.getByRole("group", { name: "Size" }).getByText("M", { exact: true }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page).toHaveURL("/cart");

  // T-shirt 49.99 + second side 12.00 + shipping 9.00.
  const number = await payForCart(page, request, `studio-${Date.now()}@example.com`, 7099);
  await signedInStaff(page, "printer-files@onepac.test", "Pia Printer", "PRODUCTION");
  await page.goto(`/admin/orders/${number}`);
  const items = page.getByRole("region", { name: "Items" });
  await expect(items.getByText("Customer design")).toBeVisible();

  // The queue renders both sides, one after the other.
  await expect
    .poll(
      async () => {
        await page.reload();
        // The order streams in after the page shell: wait for it before counting.
        await expect(items.getByText("Customer design")).toBeVisible();
        return items.getByRole("link", { name: /Download (front|back) print file/ }).count();
      },
      { timeout: 45_000, intervals: [1_000] },
    )
    .toBe(2);

  for (const side of ["front", "back"]) {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      items.getByRole("link", { name: `Download ${side} print file` }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`${number}-${side}.png`);
    const png = await readFile((await download.path())!);
    const meta = await sharp(png).metadata();
    expect([meta.width, meta.height, meta.hasAlpha]).toEqual([3543, 4724, true]);
    const { data } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    expect(data[3]).toBe(0); // transparent corner
    let inked = 0;
    for (let i = 3; i < data.length; i += 4 * 997) if (data[i] > 0) inked++;
    expect(inked).toBeGreaterThan(side === "front" ? 500 : 20);
  }

  // Visitors can't download print files.
  const href = await items.getByRole("link", { name: "Download front print file" }).getAttribute("href");
  const anon = await request.get(href!, { maxRedirects: 0 });
  expect(anon.status()).toBe(307);
});
