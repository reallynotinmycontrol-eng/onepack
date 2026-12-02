import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import pg from "pg";
import { base32Decode, hotp, totpStep } from "../src/lib/auth/totp";

type AdminRole = "OWNER" | "PRODUCTION";

/** Staff are invited with the real CLI (`pnpm admin:invite`), then enrol through the UI. */
async function invite(email: string, name: string, role: AdminRole): Promise<string> {
  const { stdout } = await promisify(execFile)("pnpm", ["-s", "admin:invite", email, name, role], {
    env: process.env,
  });
  const token = /\/admin\/setup\?token=([\w-]+)/.exec(stdout)?.[1];
  if (!token) throw new Error(`No invite link in: ${stdout}`);
  return token;
}

async function sql(text: string, values: unknown[]) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(text, values);
  } finally {
    await client.end();
  }
}

const PASSWORD = "a long staff passphrase 2026";
const codeAt = (secret: string, ms: number) => hotp(base32Decode(secret), totpStep(ms));

async function enrol(page: Page, email: string, name: string, role: AdminRole): Promise<string> {
  const token = await invite(email, name, role);
  await page.goto(`/admin/setup?token=${token}`);
  await expect(page.getByRole("heading", { name: "Set up your staff account" })).toBeVisible();
  await expect(page.getByRole("img", { name: "QR code for your authenticator app" })).toBeVisible();
  const secret = (await page.getByTestId("totp-secret").textContent())!.trim();
  await page.getByLabel(/^Password/).fill(PASSWORD);
  // The previous 30-second code (allowed drift), so the current one is still fresh for sign-in.
  await page.getByRole("textbox", { name: "Code", exact: true }).fill(codeAt(secret, Date.now() - 30_000));
  await page.getByRole("button", { name: "Finish setup" }).click();
  await expect(page).toHaveURL(/\/admin\/login\?enrolled=1$/);
  await expect(page.getByText("Your account is ready.")).toBeVisible();
  return secret;
}

async function login(page: Page, email: string, code: string) {
  await page.getByLabel(/^Email/).fill(email);
  await page.getByLabel(/^Password/).fill(PASSWORD);
  await page.getByLabel(/6-digit code/).fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();
}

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
  await expect(page.getByRole("heading", { name: "Hello, Olivia Owner" })).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "Hello, Paul Production" })).toBeVisible();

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
