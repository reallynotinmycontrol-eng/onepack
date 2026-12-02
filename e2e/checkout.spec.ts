import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import Stripe from "stripe";

// Payments run through the fake gateway; the test plays Stripe by posting signed webhooks.
const SECRET = "whsec_e2e_only_not_a_real_secret";
const stripe = new Stripe("sk_test_unused", { httpClient: Stripe.createFetchHttpClient() });

function signedEvent(id: string, type: string, session: Record<string, unknown>) {
  const payload = JSON.stringify({ id, object: "event", type, data: { object: session } });
  return { payload, signature: stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET }) };
}

async function postWebhook(request: APIRequestContext, payload: string, signature: string) {
  return request.post("/api/stripe/webhook", {
    headers: { "stripe-signature": signature, "content-type": "application/json" },
    data: payload,
  });
}

async function cartWithOneTee(page: Page) {
  await page.goto("/p/t-shirt/lion-heart");
  await page.getByRole("group", { name: "Size" }).getByText("L", { exact: true }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Added to your cart." })).toBeVisible();
  await page.goto("/cart");
}

function paidSession(sessionId: string, amount: number) {
  return {
    id: sessionId,
    object: "checkout.session",
    payment_status: "paid",
    amount_total: amount,
    currency: "chf",
    payment_intent: `pi_${sessionId}`,
    customer_details: { email: "anna@example.com", name: "Anna Muster", phone: null },
    collected_information: {
      shipping_details: {
        name: "Anna Muster",
        address: { line1: "Langstrasse 1", line2: null, postal_code: "8004", city: "Zürich", country: "CH" },
      },
    },
  };
}

test("terms must be accepted before paying", async ({ page }) => {
  await cartWithOneTee(page);
  await page.getByRole("button", { name: "Continue to payment" }).click();
  // The browser's own required-field check stops the form; nothing leaves the cart page.
  await expect(page).toHaveURL("/cart");
  expect(
    await page.getByLabel(/accept the terms/).evaluate((el: HTMLInputElement) => el.validity.valueMissing),
  ).toBe(true);
});

test("paying creates the order only when the signed webhook arrives", async ({ page, request }) => {
  await cartWithOneTee(page);
  await page.getByLabel(/accept the terms/).check();
  await page.getByRole("button", { name: "Continue to payment" }).click();

  // "Stripe" sends the customer back before the webhook: the page waits instead of trusting the redirect.
  await expect(page).toHaveURL(/\/order\/confirm\?session_id=cs_fake_/);
  await expect(page.getByText("We're confirming your payment.")).toBeVisible();
  const sessionId = new URL(page.url()).searchParams.get("session_id")!;

  const { payload, signature } = signedEvent(
    `evt_${sessionId}`,
    "checkout.session.completed",
    paidSession(sessionId, 5899),
  );
  const res = await postWebhook(request, payload, signature);
  expect(res.status()).toBe(200);
  expect(await res.json()).toMatchObject({ status: "order_created" });

  // The confirmation page notices the order and shows it.
  await expect(page).toHaveURL(/\/order\/OP-\d{4}-\d{5}\?key=[0-9a-f]{48}$/, { timeout: 10_000 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Order OP-\d{4}-\d{5}$/);
  await expect(page.getByText("Paid: waiting to be printed")).toBeVisible();
  const items = page.getByRole("region", { name: "Items" });
  await expect(items.getByText("Lion Heart")).toBeVisible();
  await expect(items.getByText("CHF 58.99")).toBeVisible();
  await expect(page.getByRole("region", { name: "Delivery" }).locator("address")).toContainText(
    "Langstrasse 1",
  );

  // The confirmation email (UWG: instant) and the staff alert arrive via the job queue.
  const orderNumber = (await page.getByRole("heading", { level: 1 }).textContent())!.replace("Order ", "");
  const mailbox = path.resolve(".data/e2e-mail");
  await expect
    .poll(
      async () => {
        const files = await readdir(mailbox).catch(() => [] as string[]);
        const mails = await Promise.all(
          files.map(async (f) => JSON.parse(await readFile(path.join(mailbox, f), "utf8"))),
        );
        return mails
          .filter((m) => m.subject.includes(orderNumber))
          .map((m) => m.to)
          .sort();
      },
      { timeout: 15_000 },
    )
    .toEqual(["anna@example.com", "shop@onepac.test"]);

  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  // The cart was emptied, and a replayed event changes nothing.
  await expect(page.getByRole("link", { name: "Cart, empty" })).toBeVisible();
  const replay = await postWebhook(request, payload, signature);
  expect(await replay.json()).toEqual({ status: "duplicate" });

  // Without the key the order page doesn't exist.
  const orderUrl = new URL(page.url());
  await page.goto(orderUrl.pathname);
  await expect(page.getByRole("heading", { name: "We couldn't find that" })).toBeVisible();
  await page.goto(`${orderUrl.pathname}?key=${"0".repeat(48)}`);
  await expect(page.getByRole("heading", { name: "We couldn't find that" })).toBeVisible();
});

test("forged or unsigned webhooks are rejected", async ({ request }) => {
  const { payload } = signedEvent("evt_forged", "checkout.session.completed", paidSession("cs_fake_x", 1));
  const forged = stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_attacker" });
  expect((await postWebhook(request, payload, forged)).status()).toBe(400);
  expect((await request.post("/api/stripe/webhook", { data: payload })).status()).toBe(400);
});

test("an abandoned payment sends the customer back to the cart", async ({ page }) => {
  await page.goto("/order/confirm?session_id=cs_fake_doesnotexist");
  await expect(page.getByText("The payment wasn't completed")).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to your cart" })).toHaveAttribute("href", "/cart");
});
