import { expect, test } from "@playwright/test";
import sharp from "sharp";

// Runs against the seeded catalogue: T-shirt CHF 49.99, second side CHF 12.00.

test.beforeEach(async ({ page }) => {
  await page.goto("/studio");
  await expect(page.locator("canvas[data-side=FRONT]")).toBeAttached();
});

test("adds and edits a text layer", async ({ page }) => {
  await page.getByRole("button", { name: "Add text" }).click();
  const layers = page
    .getByRole("region", { name: "Layers" })
    .or(page.locator("section[aria-labelledby=layers-heading]"));
  await expect(layers.getByRole("button", { name: /Your text/ })).toBeVisible();

  const textInput = page.getByLabel("Text", { exact: true });
  await textInput.fill("Zürich 8005");
  await expect(layers.getByRole("button", { name: /Zürich 8005/ })).toBeVisible();

  await page.getByLabel("Font").selectOption({ label: "Bebas Neue" });
  await expect(page.getByLabel("Font")).toHaveValue("bebas-neue");
  await expect(page.getByRole("button", { name: "Auto (best contrast)" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("printing on both sides adds the second-side surcharge", async ({ page }) => {
  const price = page.locator("section[aria-labelledby=price-heading]");
  await page.getByRole("button", { name: "Add text" }).click();
  await expect(price).toContainText("CHF 49.99");
  await expect(price).not.toContainText("Second print side");

  await page.getByRole("tab", { name: /Back/ }).click();
  await expect(page.locator("canvas[data-side=BACK]")).toBeVisible();
  await page.getByRole("button", { name: "Add text" }).click();
  await expect(price).toContainText("Second print side");
  await expect(price).toContainText("CHF 61.99");
});

test("uploaded images show their DPI and ask for consent when blurry", async ({ page }) => {
  const png = await sharp({ create: { width: 600, height: 600, channels: 4, background: "#d06a34" } })
    .png()
    .toBuffer();
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: png });

  const layers = page.locator("section[aria-labelledby=layers-heading]");
  await expect(layers.getByRole("button", { name: "logo.png" })).toBeVisible();
  // Placed as large as it stays sharp: ≥ 250 DPI.
  await expect(layers.getByText(/\d+ DPI/)).toHaveText(/^(2[5-9]\d|[3-9]\d\d) DPI$/);

  await page.getByLabel("Width (cm)").fill("25");
  await expect(layers.getByText("60 DPI")).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Too low for a sharp print");
  await expect(page.getByLabel("I accept a blurry print for low-resolution images.")).toBeVisible();
});

test("rejects files that are not images", async ({ page }) => {
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hi") });
  await expect(page.getByRole("main").getByRole("alert")).toContainText("PNG, JPG, WEBP or SVG");
});

test("layers can be reordered and removed with the keyboard", async ({ page }) => {
  await page.getByRole("button", { name: "Add text" }).click();
  await page.getByLabel("Text", { exact: true }).fill("First");
  await page.getByRole("button", { name: "Add text" }).click();
  await page.getByLabel("Text", { exact: true }).fill("Second");

  const layers = page.locator("section[aria-labelledby=layers-heading] li");
  await expect(layers).toHaveCount(2);
  await expect(layers.first()).toContainText("Second"); // newest on top
  await layers.first().getByRole("button", { name: "Move down" }).click();
  await expect(layers.first()).toContainText("First");

  // Select a layer, focus the editor and press Delete.
  await layers.first().getByRole("button", { name: /First/ }).click();
  await page
    .getByRole("tabpanel", { name: /Front print area/ })
    .getByRole("application")
    .focus();
  await page.keyboard.press("Delete");
  await expect(layers).toHaveCount(1);
  await expect(layers.first()).toContainText("Second");
});

test("changing the shirt colour keeps auto-coloured text readable", async ({ page }) => {
  await page.getByRole("button", { name: "Add text" }).click();
  const colours = page.getByRole("group", { name: /Shirt colour/ });
  await colours.getByText("White").click({ force: true });
  await expect(colours).toHaveAccessibleName(/White/);
  await page.getByRole("button", { name: "Black", exact: true }).first().click();
  // Choosing black text on a black shirt warns about contrast.
  await colours.getByText("Black").click({ force: true });
  await expect(page.getByText("This colour is hard to read on the shirt.")).toBeVisible();
});
