import { expect, test } from "@playwright/test";

// Runs against the seeded sample catalogue (prisma/seed.ts): 5 designs, T-shirt CHF 49.99, cap CHF 35.00.
// Admin tests add short-lived designs of their own (no theme), so design counts are lower bounds.

test("shop lists designs with CHF prices and can sort by name", async ({ page }) => {
  await page.goto("/shop?sort=name");
  // Results stream in after the page shell; wait for them before reading (allTextContents doesn't wait).
  await expect(page.getByRole("article").filter({ hasText: "Zürich Skyline" })).toBeVisible();
  const titles = await page.getByRole("article").getByRole("heading", { level: 3 }).allTextContents();
  expect(titles.length).toBeGreaterThanOrEqual(5);
  expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b, "en")));
  expect(titles).toEqual(expect.arrayContaining(["Afro Pride", "Lion Heart", "Zürich Skyline"]));
  await expect(page.getByRole("article").filter({ hasText: "Afro Pride" })).toContainText("CHF 49.99");
});

test("theme filter narrows the shop", async ({ page }) => {
  await page.goto("/shop");
  await page
    .getByRole("navigation", { name: "Filter by theme" })
    .getByRole("link", { name: "Africa" })
    .click();
  await expect(page).toHaveURL(/theme=africa/);
  await expect(page.getByRole("article")).toHaveCount(2);
  const titles = await page.getByRole("article").getByRole("heading").allTextContents();
  expect(titles.sort()).toEqual(["Afro Pride", "Savanna Sunset"]);
});

test("garment page shows only that garment", async ({ page }) => {
  await page.goto("/shop/cap");
  await expect(page.getByRole("heading", { level: 1, name: "Cap" })).toBeVisible();
  const cards = page.getByRole("article");
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText("Lion Heart");
  await expect(cards.first()).toContainText("CHF 35.00");
});

test("theme page lists its designs", async ({ page }) => {
  await page.goto("/themes");
  await page.getByRole("link", { name: /Animal/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Animal" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(2);
});

test("product page: price incl. VAT, colour and size choice, other styles", async ({ page }) => {
  await page.goto("/p/t-shirt/afro-pride");
  await expect(page.getByRole("heading", { level: 1, name: "Afro Pride T-Shirt" })).toBeVisible();
  await expect(page.getByText("CHF 49.99")).toBeVisible();
  await expect(page.getByText("incl. VAT").first()).toBeVisible();

  const colours = page.getByRole("group", { name: /Colour/ });
  await expect(colours.getByRole("radio")).toHaveCount(6);
  await colours.getByText("White").click({ force: true });
  await expect(colours.getByRole("radio", { name: "White" })).toBeChecked();
  await expect(colours).toHaveAccessibleName("Colour: White");

  await expect(page.getByRole("button", { name: "Choose a size" })).toBeDisabled();
  await page.getByRole("group", { name: "Size" }).getByText("M", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Add to cart" })).toBeVisible();

  await page.getByRole("link", { name: "Hoodie (front print)" }).click();
  await expect(page).toHaveURL("/p/hoodie-front/afro-pride");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Afro Pride Hoodie (front print)");
});

test("unknown product shows a not-found page that search engines skip", async ({ page }) => {
  await page.goto("/p/t-shirt/does-not-exist");
  await expect(page.getByRole("heading", { name: "We couldn't find that" })).toBeVisible();
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
});

test("shipping page shows the configured rates", async ({ page }) => {
  await page.goto("/shipping-returns");
  const table = page.getByRole("table");
  await expect(table).toContainText("Switzerland");
  await expect(table).toContainText("CHF 9.00");
  await expect(table).toContainText("Free");
});

test("home shows new designs and themes", async ({ page }) => {
  await page.goto("/");
  const fresh = page.getByRole("region", { name: "New designs" }).getByRole("article");
  await expect(fresh.first()).toBeVisible();
  expect(await fresh.count()).toBeGreaterThanOrEqual(5);
  expect(await fresh.count()).toBeLessThanOrEqual(8);
  await expect(page.getByRole("region", { name: "Shop by theme" }).getByRole("link")).toHaveCount(3);
});
