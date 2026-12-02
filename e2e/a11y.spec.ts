import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Automated WCAG 2.x A/AA checks (CLAUDE.md rule 5.7). Catches a subset of issues;
// keyboard behaviour is tested separately below.
const pages = [
  "/",
  "/styleguide",
  "/shop",
  "/shop/t-shirt",
  "/themes",
  "/themes/africa",
  "/p/t-shirt/afro-pride",
  "/about",
  "/contact",
  "/faq",
  "/shipping-returns",
  "/studio",
  "/cart",
];

for (const path of pages) {
  test(`${path} has no axe violations`, async ({ page }) => {
    await page.goto(path);
    // Wait for streamed content so axe never checks a half-rendered page.
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // The studio loads its editor in the browser after the page; check the finished page.
    if (path === "/studio") await expect(page.locator("canvas[data-side=FRONT]")).toBeAttached();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
  });
}
