import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/checkout/auto-refresh";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { t } from "@/content/strings";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: t.order.confirmTitle, robots: { index: false } };

/**
 * Stripe sends the customer here after paying. This page never creates or changes
 * an order (rule 5.2): it waits until the webhook has, then shows it.
 */
export default function ConfirmPage({ searchParams }: PageProps<"/order/confirm">) {
  return (
    <Container className="py-16">
      <h1 className="text-4xl">{t.order.confirmTitle}</h1>
      <Suspense fallback={<p className="text-fg-muted mt-4">{t.order.confirming}</p>}>
        <Status searchParams={searchParams} />
      </Suspense>
    </Container>
  );
}

async function Status({ searchParams }: { searchParams: PageProps<"/order/confirm">["searchParams"] }) {
  const raw = (await searchParams).session_id;
  const sessionId = typeof raw === "string" && /^cs_[A-Za-z0-9_]{1,200}$/.test(raw) ? raw : null;
  const attempt = sessionId
    ? await db.checkoutAttempt.findUnique({
        where: { stripeCheckoutSessionId: sessionId },
        select: { status: true, order: { select: { number: true, viewToken: true } } },
      })
    : null;

  if (attempt?.order) redirect(`/order/${attempt.order.number}?key=${attempt.order.viewToken}`);
  if (!attempt || attempt.status === "EXPIRED") {
    return (
      <div className="mt-4 flex flex-col items-start gap-4">
        <p>{t.order.notCompleted}</p>
        <ButtonLink href="/cart">{t.order.backToCart}</ButtonLink>
      </div>
    );
  }
  return (
    <div className="mt-4 flex flex-col gap-2" aria-live="polite">
      <p>{t.order.confirming}</p>
      <AutoRefresh slowMessage={t.order.slow} />
    </div>
  );
}
