import "dotenv/config";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);

/**
 * Browser tests run against the production build: `pnpm build && pnpm test:e2e`.
 * They need DATABASE_URL pointing at a freshly seeded database (sample catalogue).
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "off",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `scripts/start-standalone.sh ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
    // No R2 in tests: the local storage driver stands in (never used in real production).
    // Payments: a fake gateway stands in for Stripe's hosted page; orders still come only from
    // webhooks signed with this test secret (the tests sign them, like Stripe would).
    env: {
      ENABLE_STYLEGUIDE: "true",
      STORAGE_DRIVER: "local",
      LOCAL_STORAGE_DIR: path.resolve(".data/e2e-storage"),
      PAYMENTS_DRIVER: "fake",
      STRIPE_WEBHOOK_SECRET: "whsec_e2e_only_not_a_real_secret",
      // Emails go to a folder the tests read (the job worker runs inside the app).
      // Absolute paths: the standalone server changes its working directory to .next/standalone.
      MAIL_DRIVER: "file",
      MAIL_DIR: path.resolve(".data/e2e-mail"),
      ADMIN_ALERT_EMAIL: "shop@onepac.test",
      // Staff sign-in (session cookies + 2FA secrets at rest). Test-only value.
      // The proxy reloads redirects at once (production: once a minute) and writes misses quickly.
      REDIRECTS_TTL_MS: "0",
      AUTH_SECRET: "e2e-only-auth-secret-never-use-in-production",
      // Every test signs in from 127.0.0.1; production keeps the default of 20 per 15 minutes.
      LOGIN_IP_LIMIT: "200",
    },
    timeout: 60_000,
  },
});
