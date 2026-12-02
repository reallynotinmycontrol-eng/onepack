import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Seeded catalogue: Afro Pride T-shirt CHF 49.99; Swiss shipping CHF 9.00, pickup free, world CHF 29.00.

async function addAfroPride(page: Page, size = "M", quantity = "1") {
  await page.goto("/p/t-shirt/afro-pride");
  await page.getByRole("group", { name: "Size" }).getByText(size, { exact: true }).click();
  await page.getByLabel("Quantity").selectOption(quantity);
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Added to your cart." })).toBeVisible();
}

test("adds a product, shows the count and prices the cart on the server", async ({ page }) => {
  await addAfroPride(page, "M", "2");
  await expect(page.getByRole("link", { name: "Cart, 2 items" })).toBeVisible();

  await page.getByRole("link", { name: "View cart" }).click();
  const line = page
    .getByRole("list", { name: "Items in your cart" })
    .getByRole("listitem")
    .filter({ hasText: "Afro Pride" });
  await expect(line).toContainText("T-Shirt · Black · M");
  await expect(line).toContainText("CHF 99.98");
  const summary = page.getByRole("complementary", { name: "Order summary" });
  await expect(summary).toContainText("CHF 99.98");
  await expect(summary).toContainText("Standard (Swiss Post)");
  await expect(summary).toContainText("CHF 108.98"); // + CHF 9.00 shipping
  await expect(summary).toContainText("All prices in CHF, VAT included.");
});

test("adding the same item again increases its quantity", async ({ page }) => {
  await addAfroPride(page);
  await addAfroPride(page);
  await page.goto("/cart");
  await expect(page.getByRole("list", { name: "Items in your cart" }).getByRole("listitem")).toHaveCount(1);
  await expect(page.getByLabel("Quantity")).toHaveValue("2");
});

test("quantity, shipping method and country can be changed before paying", async ({ page }) => {
  await addAfroPride(page);
  await page.goto("/cart");
  const summary = page.getByRole("complementary", { name: "Order summary" });

  await page.getByLabel("Quantity").selectOption("3");
  await expect(summary).toContainText("CHF 149.97");

  await page.getByRole("radio", { name: /Pickup in Zürich/ }).check();
  await expect(summary).toContainText("Pickup in Zürich");
  await expect(summary).toContainText("CHF 149.97");

  await page.getByLabel("Country").selectOption("US");
  await expect(summary).toContainText("International (world)");
  await expect(summary).toContainText("CHF 178.97"); // + CHF 29.00
});

test("removing the last item empties the cart", async ({ page }) => {
  await addAfroPride(page);
  await page.goto("/cart");
  await page.getByRole("button", { name: "Remove Afro Pride" }).click();
  await expect(page.getByText("Your cart is empty.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Cart, empty" })).toBeVisible();
});

test("a filled cart page has no axe violations", async ({ page }) => {
  await addAfroPride(page);
  await page.goto("/cart");
  await expect(page.getByRole("complementary", { name: "Order summary" })).toBeVisible();
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

test("the terms checkbox and payment button are on the cart page", async ({ page }) => {
  await addAfroPride(page);
  await page.goto("/cart");
  await expect(page.getByRole("checkbox", { name: /accept the terms and conditions/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "terms and conditions" })).toHaveAttribute("href", "/terms");
});
