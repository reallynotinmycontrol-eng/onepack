import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { codeAt, enrol, login, sql } from "./support";

test("the admin is closed to visitors and not indexed", async ({ page }) => {
  for (const path of ["/admin", "/admin/settings"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/admin\/login$/);
  }
  await expect(page.getByRole("heading", { name: "Staff sign-in" })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);

  await page.goto("/admin/setup?token=not-a-real-invite-token-xyz");
  await expect(page.getByText("This invite link is invalid or has expired.")).toBeVisible();
});

test("an invited owner sets up 2FA, signs in and out", async ({ page }, info) => {
  const email = `owner-${info.project.name}@onepac.test`;
  const secret = await enrol(page, email, "Olivia Owner", "OWNER");

  await login(page, email, "000000");
  await expect(page.getByText("Wrong email, password or code.")).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/login/);

  await login(page, email, codeAt(secret, Date.now()));
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Orders", level: 1 })).toBeVisible();
  await expect(page.getByText("Olivia Owner (Owner)")).toBeVisible();

  await page.goto("/admin/settings");
  await expect(page.getByRole("main").getByRole("heading", { name: "Settings" })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
});

test("production staff can't open owner-only settings", async ({ page }, info) => {
  const email = `production-${info.project.name}@onepac.test`;
  const secret = await enrol(page, email, "Paul Production", "PRODUCTION");
  await login(page, email, codeAt(secret, Date.now()));
  await expect(page.getByText("Paul Production (Production)")).toBeVisible();

  await page.goto("/admin/designs");
  await expect(page.getByRole("main").getByRole("heading", { name: "Designs" })).toBeVisible();
  // The check runs on the server, so nothing of the page is sent (the page streams, so no 404 status).
  await page.goto("/admin/settings");
  await expect(page.getByRole("main").getByText("your role doesn't give you access")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Settings" })).toHaveCount(0);

  // Deactivating someone signs them out on their next request.
  await sql(`UPDATE "AdminUser" SET active = false WHERE email = $1`, [email]);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
});
