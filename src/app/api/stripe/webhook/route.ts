import { apiError } from "@/lib/api";
import { getStripeForWebhooks } from "@/lib/checkout/gateway";
import { handleStripeEvent } from "@/lib/checkout/webhook";
import { db } from "@/lib/db";

/**
 * Stripe webhook: the only way an order is created (CLAUDE.md rule 5.2).
 * The signature is checked against the raw body before anything is read.
 * Staging's basic auth skips this path (see Caddyfile).
 */
export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return apiError(503, "NOT_CONFIGURED", "Payments are not configured");
  const signature = request.headers.get("stripe-signature");
  if (!signature) return apiError(400, "NO_SIGNATURE", "Missing signature");

  const body = await request.text();
  if (body.length > 1_000_000) return apiError(413, "TOO_LARGE", "Payload too large");

  let event: unknown;
  try {
    event = getStripeForWebhooks().webhooks.constructEvent(body, signature, secret);
  } catch {
    return apiError(400, "BAD_SIGNATURE", "Invalid signature");
  }

  // Errors here return 500 so Stripe retries; the event id makes retries safe.
  const result = await handleStripeEvent(db, event);
  // TODO(module 6, emails): enqueue the confirmation email when result.status === "order_created".
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
