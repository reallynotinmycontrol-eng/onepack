import { expect, test } from "@playwright/test";

test("skip link is the first stop and jumps to the main content", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium");
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await skip.press("Enter");
  await expect(page.locator("main#main")).toBeFocused();
});

test("footer links the Impressum on every page", async ({ page }) => {
  for (const path of ["/", "/styleguide"]) {
    await page.goto(path);
    await expect(page.getByRole("contentinfo").getByRole("link", { name: "Impressum" })).toHaveAttribute(
      "href",
      "/impressum",
    );
  }
});

test("mobile menu opens, closes with Escape and returns focus", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile-only menu");
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Open menu" });
  await toggle.click();
  await expect(page.getByRole("button", { name: "Close menu" })).toHaveAttribute("aria-expanded", "true");
  await expect(
    page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Shop" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeFocused();
});

test("colour swatches work with arrow keys", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard test");
  await page.goto("/styleguide");
  const group = page.getByRole("group", { name: "Colour" });
  await group.getByRole("radio", { name: "Black" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(group.getByRole("radio", { name: "Blue" })).toBeChecked();
});
