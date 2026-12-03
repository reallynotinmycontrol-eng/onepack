/**
 * Development only: "pays" a checkout made with the fake payment page, by sending the
 * signed `checkout.session.completed` webhook Stripe would send. The shop then creates
 * the order exactly as in production (rule 5.2: orders come only from the webhook).
 *
 *   pnpm dev:pay                      # the newest unpaid fake checkout
 *   pnpm dev:pay cs_fake_… [email]    # a specific one
 *
 * Needs STRIPE_WEBHOOK_SECRET in .env (any value starting with whsec_ works locally) and
 * the dev server running.
 */
import "dotenv/config";
import pg from "pg";
import Stripe from "stripe";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("dev:pay is for development only.");
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret?.startsWith("whsec_")) {
    throw new Error("Set STRIPE_WEBHOOK_SECRET in .env (e.g. whsec_local_dev_only) and restart pnpm dev.");
  }
  const [sessionArg, email = "test@example.com"] = process.argv.slice(2);
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const { rows } = await db.query(
    `SELECT "stripeCheckoutSessionId" AS id, "totalRappen" AS total FROM "CheckoutAttempt"
     WHERE "stripeCheckoutSessionId" LIKE 'cs_fake_%' AND ($1::text IS NULL OR "stripeCheckoutSessionId" = $1)
       AND NOT EXISTS (SELECT 1 FROM "Order" o WHERE o."checkoutAttemptId" = "CheckoutAttempt".id)
     ORDER BY "createdAt" DESC LIMIT 1`,
    [sessionArg ?? null],
  );
  await db.end();
  const attempt = rows[0];
  if (!attempt) throw new Error("No unpaid checkout from the fake payment page found.");

  const session = {
    id: attempt.id,
    object: "checkout.session",
    payment_status: "paid",
    amount_total: attempt.total,
    currency: "chf",
    payment_intent: `pi_${attempt.id}`,
    customer_details: { email, name: "Test Customer", phone: null },
    collected_information: {
      shipping_details: {
        name: "Test Customer",
        address: {
          line1: "Heinrichstrasse 75",
          line2: null,
          postal_code: "8005",
          city: "Zürich",
          country: "CH",
        },
      },
    },
  };
  const payload = JSON.stringify({
    id: `evt_dev_${attempt.id}`,
    object: "event",
    type: "checkout.session.completed",
    data: { object: session },
  });
  const stripe = new Stripe("sk_test_unused", { httpClient: Stripe.createFetchHttpClient() });
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const res = await fetch(`${site}/api/stripe/webhook`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "stripe-signature": stripe.webhooks.generateTestHeaderString({ payload, secret }),
    },
    body: payload,
  });
  if (!res.ok) throw new Error(`The shop refused the payment (HTTP ${res.status}): ${await res.text()}`);
  console.log(
    `Paid ${attempt.id} (CHF ${(attempt.total / 100).toFixed(2)}). The confirmation page will show the order.`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
