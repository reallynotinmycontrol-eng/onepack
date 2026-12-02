/** Shared helpers for the browser tests: playing Stripe, reading the test mailbox, staff sign-in. */
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import pg from "pg";
import Stripe from "stripe";
import { base32Decode, hotp, totpStep } from "../src/lib/auth/totp";

// ── Payments: the fake gateway + webhooks signed like Stripe's ──────────────

export const WEBHOOK_SECRET = "whsec_e2e_only_not_a_real_secret";
export const stripe = new Stripe("sk_test_unused", { httpClient: Stripe.createFetchHttpClient() });

export function signedEvent(id: string, type: string, session: Record<string, unknown>) {
  const payload = JSON.stringify({ id, object: "event", type, data: { object: session } });
  return {
    payload,
    signature: stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET }),
  };
}

export async function postWebhook(request: APIRequestContext, payload: string, signature: string) {
  return request.post("/api/stripe/webhook", {
    headers: { "stripe-signature": signature, "content-type": "application/json" },
    data: payload,
  });
}

export async function cartWithOneTee(page: Page) {
  await page.goto("/p/t-shirt/lion-heart");
  await page.getByRole("group", { name: "Size" }).getByText("L", { exact: true }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Added to your cart." })).toBeVisible();
  await page.goto("/cart");
}

export function paidSession(sessionId: string, amount: number, email = "anna@example.com") {
  return {
    id: sessionId,
    object: "checkout.session",
    payment_status: "paid",
    amount_total: amount,
    currency: "chf",
    payment_intent: `pi_${sessionId}`,
    customer_details: { email, name: "Anna Muster", phone: null },
    collected_information: {
      shipping_details: {
        name: "Anna Muster",
        address: { line1: "Langstrasse 1", line2: null, postal_code: "8004", city: "Zürich", country: "CH" },
      },
    },
  };
}

/** A paid order for one Lion Heart T-shirt (L), delivered in Switzerland. Returns its number. */
export async function placePaidOrder(page: Page, request: APIRequestContext, email: string): Promise<string> {
  await cartWithOneTee(page);
  return payForCart(page, request, email, 5899);
}

/** Check out the current cart (on /cart) and play Stripe's webhook for `amount` rappen. */
export async function payForCart(page: Page, request: APIRequestContext, email: string, amount: number) {
  await page.getByLabel(/accept the terms/).check();
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await expect(page).toHaveURL(/\/order\/confirm\?session_id=cs_fake_/);
  const sessionId = new URL(page.url()).searchParams.get("session_id")!;
  const { payload, signature } = signedEvent(
    `evt_${sessionId}`,
    "checkout.session.completed",
    paidSession(sessionId, amount, email),
  );
  expect((await postWebhook(request, payload, signature)).status()).toBe(200);
  await expect(page).toHaveURL(/\/order\/OP-\d{4}-\d{5}\?key=/, { timeout: 10_000 });
  return (await page.getByRole("heading", { level: 1 }).textContent())!.replace("Order ", "");
}

// ── Mail ─────────────────────────────────────────────────────────────────────

export const MAILBOX = path.resolve(".data/e2e-mail");

export async function mails(): Promise<{ to: string; subject: string; text: string }[]> {
  const files = await readdir(MAILBOX).catch(() => [] as string[]);
  return Promise.all(files.map(async (f) => JSON.parse(await readFile(path.join(MAILBOX, f), "utf8"))));
}

// ── Staff ────────────────────────────────────────────────────────────────────

export type AdminRole = "OWNER" | "PRODUCTION";
export const STAFF_PASSWORD = "a long staff passphrase 2026";
export const codeAt = (secret: string, ms: number) => hotp(base32Decode(secret), totpStep(ms));
/** A code that wasn't used for enrolment yet: the next 30-second step (within the allowed drift). */
export const nextCode = (secret: string) => codeAt(secret, Date.now() + 30_000);

/** Staff are invited with the real CLI (`pnpm admin:invite`). Returns the one-time token. */
export async function invite(email: string, name: string, role: AdminRole): Promise<string> {
  const { stdout } = await promisify(execFile)("pnpm", ["-s", "admin:invite", email, name, role], {
    env: process.env,
  });
  const token = /\/admin\/setup\?token=([\w-]+)/.exec(stdout)?.[1];
  if (!token) throw new Error(`No invite link in: ${stdout}`);
  return token;
}

export async function sql(text: string, values: unknown[]) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    return (await client.query(text, values)).rows;
  } finally {
    await client.end();
  }
}

/** Invite, then set up password + authenticator through the UI. Returns the TOTP secret. */
export async function enrol(page: Page, email: string, name: string, role: AdminRole): Promise<string> {
  const token = await invite(email, name, role);
  await page.goto(`/admin/setup?token=${token}`);
  await expect(page.getByRole("heading", { name: "Set up your staff account" })).toBeVisible();
  await expect(page.getByRole("img", { name: "QR code for your authenticator app" })).toBeVisible();
  const secret = (await page.getByTestId("totp-secret").textContent())!.trim();
  await page.getByLabel(/^Password/).fill(STAFF_PASSWORD);
  // The current code: it stays valid one step past a 30-second boundary, so a slow submit still works.
  // Sign-in then uses the next step's code (`nextCode`), which the server's drift allowance accepts.
  await page.getByRole("textbox", { name: "Code", exact: true }).fill(codeAt(secret, Date.now()));
  await page.getByRole("button", { name: "Finish setup" }).click();
  await expect(page).toHaveURL(/\/admin\/login\?enrolled=1$/);
  await expect(page.getByText("Your account is ready.")).toBeVisible();
  return secret;
}

export async function login(page: Page, email: string, code: string) {
  await page.getByLabel(/^Email/).fill(email);
  await page.getByLabel(/^Password/).fill(STAFF_PASSWORD);
  await page.getByLabel(/6-digit code/).fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** A signed-in staff member, ready on the orders board. */
export async function signedInStaff(page: Page, email: string, name: string, role: AdminRole) {
  const secret = await enrol(page, email, name, role);
  await login(page, email, nextCode(secret));
  await expect(page.getByRole("heading", { name: "Orders", level: 1 })).toBeVisible();
}
