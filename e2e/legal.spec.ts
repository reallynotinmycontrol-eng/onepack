import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];

// UWG Art. 3(1)(s): identity, address and email, linked from every page's footer.
test("every footer links the Impressum, privacy policy and terms", async ({ page }) => {
  for (const start of ["/", "/shop", "/cart"]) {
    await page.goto(start);
    const footer = page.getByRole("contentinfo");
    for (const name of ["Impressum", "Privacy", "Terms"]) {
      await expect(footer.getByRole("link", { name, exact: true })).toBeVisible();
    }
  }

  await page.getByRole("contentinfo").getByRole("link", { name: "Impressum", exact: true }).click();
  await expect(page).toHaveURL(/\/impressum$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Impressum");
  const address = page.locator("main address");
  await expect(address).toContainText("Heinrichstrasse 75");
  await expect(address).toContainText("8005 Zürich");
  await expect(page.getByRole("link", { name: /@onepac\.shop$/ })).toHaveAttribute("href", /^mailto:/);
  const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

test("privacy policy and terms are readable and accessible", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy policy");
  await expect(page.getByRole("heading", { name: "Your rights" })).toBeVisible();
  await expect(page.getByText(/'op_cart' remembers your shopping cart/)).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/privacy$/);
  let axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  await page.goto("/terms");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Terms and conditions");
  await expect(page.getByRole("heading", { name: "5. Your own designs" })).toBeVisible();
  axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});
