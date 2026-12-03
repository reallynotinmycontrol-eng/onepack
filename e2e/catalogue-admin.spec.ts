import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { placePaidOrder, signedInStaff, sql } from "./support";

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
// The page streams, so a hidden product shows the not-found page without a 404 status.
const GONE = "We couldn't find that";
const cuid = () => `ce2e${randomBytes(10).toString("hex")}`;

async function noAxeViolations(page: Page) {
  // A client-side navigation swaps the <title> for a moment: scan the settled page.
  await expect(page.locator("head > title")).toHaveCount(1);
  const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

const ownDesigns: string[] = [];
test.afterEach(async () => {
  // Remove this test's designs again (listings go with them), so the shop's sample catalogue stays as seeded.
  if (ownDesigns.length) await sql(`DELETE FROM "Design" WHERE id = ANY($1)`, [ownDesigns.splice(0)]);
});

/** A design of this test's own (T-shirt + sweatshirt pages), so shared sample designs stay untouched. */
async function ownDesign(tag: string) {
  const id = cuid();
  ownDesigns.push(id);
  const slug = `e2e-${tag}`;
  const number = 60000 + Math.floor(Math.random() * 30000);
  await sql(`INSERT INTO "Design" (id, number, title, slug, "updatedAt") VALUES ($1, $2, $3, $4, now())`, [
    id,
    number,
    `E2E ${tag}`,
    slug,
  ]);
  await sql(
    `INSERT INTO "Listing" (id, "designId", "garmentId", "updatedAt")
     SELECT $1 || g.code, $2, g.id, now() FROM "Garment" g WHERE g.code IN ('TSHIRT', 'SWEAT')`,
    [id, id],
  );
  return { id, slug, number, title: `E2E ${tag}` };
}

test("staff edit a design, hide one product page and replace the print artwork", async ({ page }, info) => {
  const tag = `${info.project.name}-${Date.now()}`;
  const d = await ownDesign(tag);
  await signedInStaff(page, `printer-designs-${info.project.name}@onepac.test`, "Pia Printer", "PRODUCTION");

  // Production staff see designs and uploads, not prices, settings or redirects.
  const nav = page.getByRole("navigation", { name: "Admin" });
  await expect(nav.getByRole("link", { name: "Designs" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Uploads" })).toBeVisible();
  for (const owner of ["Garments & prices", "Redirects", "Settings"]) {
    await expect(nav.getByRole("link", { name: owner })).toHaveCount(0);
  }
  await page.goto("/admin/settings");
  await expect(page.getByText("your role doesn't give you access")).toBeVisible();

  // Find it by number.
  await page.goto("/admin/designs");
  await page.getByRole("search", { name: "Search designs" }).getByRole("searchbox").fill(String(d.number));
  await page.getByRole("button", { name: "Apply" }).click();
  await page.getByRole("link", { name: d.title, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`${d.number} · ${d.title}`);
  await noAxeViolations(page);

  await page.getByLabel("Title").fill(`${d.title} Renamed`);
  await page.getByLabel("Tags (comma-separated)").fill("Lion, lion, savanna");
  await page.getByRole("button", { name: "Save design" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Title")).toHaveValue(`${d.title} Renamed`);
  await expect(page.getByLabel("Tags (comma-separated)")).toHaveValue("lion, savanna");

  // The shop shows the new title; hiding the sweatshirt page removes only that page.
  const shop = await page.context().newPage();
  await shop.goto(`/p/t-shirt/${d.slug}`);
  await expect(shop.getByRole("heading", { level: 1 })).toContainText(`${d.title} Renamed`);
  await page.getByRole("button", { name: "Hide Sweatshirt" }).click();
  await expect(page.getByRole("button", { name: "Show Sweatshirt" })).toBeVisible();
  await shop.goto(`/p/sweatshirt/${d.slug}`);
  await expect(shop.getByRole("heading", { level: 1 })).toHaveText(GONE);
  await shop.goto(`/p/t-shirt/${d.slug}`);
  await expect(shop.getByRole("heading", { level: 1 })).toContainText(`${d.title} Renamed`);

  // Hidden for licensing: gone from the shop everywhere.
  await page.getByLabel(/^Hidden for licensing/).check();
  await page.getByLabel("Licensing note").fill("Looks like a club logo");
  await page.getByRole("button", { name: "Save design" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await shop.goto(`/p/t-shirt/${d.slug}`);
  await expect(shop.getByRole("heading", { level: 1 })).toHaveText(GONE);
  await shop.close();

  // Print-ready artwork goes straight to storage; the server checks it and reads its size.
  const png = await sharp({ create: { width: 354, height: 472, channels: 4, background: "#1b4332" } })
    .png()
    .toBuffer();
  await page
    .getByLabel("Upload print-ready artwork")
    .setInputFiles({ name: "art.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("Artwork saved (354 × 472 px).")).toBeVisible();
  await expect(page.getByText(/^Current artwork:/)).toBeVisible();

  // A file pretending to be a PNG is refused.
  await page
    .getByLabel("Upload print-ready artwork")
    .setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("not an image at all") });
  await expect(
    page.getByRole("status").filter({ hasText: "That file isn't a PNG, JPG or SVG." }),
  ).toBeVisible();

  const rows = await sql(`SELECT action FROM "AuditLog" WHERE "entityId" = $1 ORDER BY "createdAt"`, [d.id]);
  expect(rows.map((r) => r.action)).toEqual(
    expect.arrayContaining(["design.updated", "design.artwork_uploaded"]),
  );
});

test("the owner changes a garment price and the shop shows it at once", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "prices are shared by all tests: change them from one browser");
  const d = await ownDesign(`price-${Date.now()}`);
  await signedInStaff(page, "owner-prices@onepac.test", "Otto Owner", "OWNER");
  await page
    .getByRole("navigation", { name: "Admin" })
    .getByRole("link", { name: "Garments & prices" })
    .click();
  await expect(page.getByRole("heading", { name: "Garments & prices", level: 1 })).toBeVisible();
  await noAxeViolations(page);
  const sweat = page.getByRole("region", { name: /^Sweatshirt/ });
  const price = sweat.getByLabel("Price (CHF)");
  const before = await price.inputValue();

  await price.fill("12.345");
  await sweat.getByRole("button", { name: "Save Sweatshirt" }).click();
  await expect(sweat.getByRole("status")).toHaveText("Enter the price like 49.90.");

  try {
    await price.fill("64,50");
    await sweat.getByLabel("XL (± CHF)").fill("+3");
    await sweat.getByRole("button", { name: "Save Sweatshirt" }).click();
    await expect(sweat.getByRole("status")).toHaveText("Saved.");
    await page.goto(`/p/sweatshirt/${d.slug}`);
    await expect(page.getByText("CHF 64.50").first()).toBeVisible();
  } finally {
    await page.goto("/admin/garments");
    await sweat.getByLabel("Price (CHF)").fill(before);
    await sweat.getByLabel("XL (± CHF)").fill("0");
    await sweat.getByRole("button", { name: "Save Sweatshirt" }).click();
    await expect(sweat.getByRole("status")).toHaveText("Saved.");
  }
});

test("the owner checks settings and fixes a missing page with a redirect", async ({ page }, info) => {
  const tag = `${info.project.name}-${Date.now()}`;
  await signedInStaff(page, `owner-redirects-${info.project.name}@onepac.test`, "Otto Owner", "OWNER");

  await page.goto("/admin/settings");
  await noAxeViolations(page);
  const vat = page.getByLabel("VAT rate (%)");
  const rate = await vat.inputValue();
  await vat.fill("abc");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Enter the VAT rate in percent" })).toBeVisible();
  await vat.fill(rate);
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Shipping rates" }).getByLabel("Price (CHF)").first(),
  ).toBeVisible();

  // A visitor asked for an old address that doesn't exist (recorded by the redirect lookup).
  const missing = `/product/e2e-gone-${tag}`;
  await sql(`INSERT INTO "RedirectMiss" (id, path, hits) VALUES ($1, $2, 7)`, [cuid(), missing]);
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Redirects" }).click();
  await expect(page.getByRole("heading", { name: "Redirects", level: 1 })).toBeVisible();
  await noAxeViolations(page);
  const misses = page.getByRole("region", { name: /^Not found/ });
  await expect(misses.getByText(missing, { exact: true })).toBeVisible();

  // Admin paths can't be hijacked.
  const add = page.getByRole("region", { name: "Add or change a redirect" });
  await add.getByLabel("Old path").fill("/admin/settings");
  await add.getByLabel("New path or https:// address").fill("/");
  await add.getByRole("button", { name: "Save redirect" }).click();
  await expect(add.getByRole("status")).toContainText("can't be redirected");

  // Fix the miss: it leaves the list and shows as a staff redirect.
  const fix = misses.locator("li").filter({ hasText: missing });
  await fix.getByLabel("Redirect to").fill("/shop");
  await fix.getByRole("button", { name: `Redirect ${missing}` }).click();
  await expect(misses.getByText(missing, { exact: true })).toHaveCount(0);
  await page.getByRole("search", { name: "Search redirects" }).getByRole("searchbox").fill(tag);
  await page.getByRole("search", { name: "Search redirects" }).getByRole("button").click();
  const row = page.getByRole("row").filter({ hasText: missing });
  await expect(row).toContainText("/shop");
  await expect(row).toContainText("Added by staff");

  await row.getByRole("button", { name: `Delete redirect from ${missing}` }).click();
  await expect(page.getByRole("row").filter({ hasText: missing })).toHaveCount(0);
});

test("staff review customer uploads in paid orders", async ({ page, request }, info) => {
  const number = await placePaidOrder(
    page,
    request,
    `uploads-${info.project.name}-${Date.now()}@example.com`,
  );
  // Attach a customer upload to the order's line, as a studio design would.
  const name = `photo-${info.project.name}-${Date.now()}.png`;
  const [upload, custom] = [cuid(), cuid()];
  await sql(
    `INSERT INTO "Upload" (id, "r2Key", "originalName", "mimeType", "widthPx", "heightPx", status)
     VALUES ($1, $2, $3, 'image/png', 1200, 1600, 'READY')`,
    [upload, `uploads/e2e/${upload}.png`, name],
  );
  await sql(
    `INSERT INTO "Customisation" (id, "garmentId", "colourId", "minDpi", "updatedAt")
     SELECT $1, g.id, c.id, 120, now() FROM "Garment" g, "Colour" c WHERE g.code = 'TSHIRT' AND c.code = 'WHITE'`,
    [custom],
  );
  await sql(`INSERT INTO "_CustomisationToUpload" ("A", "B") VALUES ($1, $2)`, [custom, upload]);
  await sql(
    `UPDATE "OrderItem" SET "customisationId" = $1 WHERE "orderId" = (SELECT id FROM "Order" WHERE number = $2)`,
    [custom, number],
  );

  await signedInStaff(page, `printer-uploads-${info.project.name}@onepac.test`, "Pia Printer", "PRODUCTION");
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Uploads" }).click();
  const card = page.getByRole("listitem").filter({ hasText: name });
  await expect(card).toContainText("1200 × 1600 px");
  await expect(card).toContainText("120 DPI");
  await expect(card.getByRole("link", { name: `Order ${number}` })).toBeVisible();
  await noAxeViolations(page);

  await card.getByLabel("Note (optional)").fill("Own photo, fine");
  await card.getByRole("button", { name: `Mark ${name} as reviewed` }).click();
  await expect(page.getByRole("listitem").filter({ hasText: name })).toHaveCount(0);
  await page.getByRole("link", { name: "Reviewed", exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: name })).toContainText("Own photo, fine");
});
