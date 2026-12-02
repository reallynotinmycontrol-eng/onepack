import { render, toPlainText } from "@react-email/render";
import { createElement } from "react";
import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import { t } from "@/content/strings";
import {
  AdminNewOrderEmail,
  OrderConfirmationEmail,
  OrderStatusEmail,
  type EmailOrder,
} from "@/emails/order-emails";
import type { Mailer } from "@/lib/mail/mailer";
import { formatChf } from "@/lib/money";
import { parseSetting, settingDefaults, type SettingKey } from "@/lib/settings";

export const STATUS_EMAILS = ["READY_FOR_PICKUP", "SHIPPED", "CANCELLED", "REFUNDED"] as const;

export const emailJob = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("order-confirmation"), orderId: z.string() }),
  z.object({ kind: z.literal("admin-new-order"), orderId: z.string() }),
  z.object({ kind: z.literal("order-status"), orderId: z.string(), status: z.enum(STATUS_EMAILS) }),
]);
export type EmailJob = z.infer<typeof emailJob>;

/** One email per order and kind, ever: the log key, and the provider's idempotency key. */
export function emailLogKind(job: EmailJob): string {
  return job.kind === "order-status" ? `status:${job.status}` : job.kind;
}

async function setting(db: PrismaClient, key: SettingKey & `email.${string}`): Promise<string> {
  const row = await db.setting.findUnique({ where: { key } });
  try {
    return row ? (parseSetting(key, row.value) as string) : (settingDefaults[key] as string);
  } catch {
    return settingDefaults[key] as string;
  }
}

export interface EmailContext {
  siteUrl: string;
  adminEmail?: string;
}

export async function handleEmailJob(
  db: PrismaClient,
  mailer: Mailer,
  data: unknown,
  ctx: EmailContext,
): Promise<"sent" | "skipped"> {
  const job = emailJob.parse(data);
  const kind = emailLogKind(job);
  const order = await db.order.findUnique({
    where: { id: job.orderId },
    include: { items: { orderBy: { id: "asc" } } },
  });
  if (!order) return "skipped";
  if (await db.emailLog.findUnique({ where: { orderId_kind: { orderId: order.id, kind } } }))
    return "skipped";

  const site = ctx.siteUrl.replace(/\/+$/, "");
  const country = order.shipCountry
    ? new Intl.DisplayNames(["en"], { type: "region" }).of(order.shipCountry)
    : null;
  const view: EmailOrder = {
    number: order.number,
    name: order.name,
    email: order.email,
    url: `${site}/order/${order.number}?key=${order.viewToken}`,
    fulfilment: order.fulfilment,
    address: [
      order.name,
      order.shipLine1,
      order.shipLine2,
      [order.shipPostalCode, order.shipCity].filter(Boolean).join(" "),
      country,
    ].filter((l): l is string => !!l),
    items: order.items.map((i) => ({
      title: i.designTitle ?? t.order.yourDesign,
      detail: `${i.garmentName} · ${i.colourName} · ${i.sizeCode}`,
      quantity: i.quantity,
      lineTotalRappen: i.lineTotalRappen,
    })),
    subtotalRappen: order.subtotalRappen,
    shippingRappen: order.shippingRappen,
    shippingName: order.shippingRateName,
    totalRappen: order.totalRappen,
    vatLine: order.vatRegistered
      ? t.cart.vatIncluded(`${(order.vatRateBasisPoints / 100).toFixed(1)}%`, formatChf(order.vatRappen))
      : t.cart.pricesInclVat,
    trackingNumber: order.trackingNumber,
    lowDpi: order.lowDpiFlag,
  };

  let to: string | undefined;
  let subject: string;
  let element;
  switch (job.kind) {
    case "order-confirmation":
      to = order.email;
      subject = t.emails.confirmation.subject(order.number);
      element = createElement(OrderConfirmationEmail, {
        order: view,
        intro: await setting(db, "email.orderConfirmationIntro"),
      });
      break;
    case "admin-new-order":
      to = ctx.adminEmail;
      subject = t.emails.admin.subject(order.number, formatChf(order.totalRappen));
      element = createElement(AdminNewOrderEmail, {
        order: view,
        adminUrl: `${site}/admin/orders/${order.number}`,
      });
      break;
    case "order-status": {
      to = order.email;
      subject = t.emails.status[job.status].subject(order.number);
      const intro =
        job.status === "SHIPPED"
          ? await setting(db, "email.shippedIntro")
          : job.status === "READY_FOR_PICKUP"
            ? await setting(db, "email.readyForPickupIntro")
            : job.status === "CANCELLED"
              ? t.emails.cancelledIntro
              : t.emails.refundedIntro;
      element = createElement(OrderStatusEmail, { order: view, status: job.status, intro });
      break;
    }
  }
  if (!to) return "skipped"; // e.g. no admin address configured

  const html = await render(element);
  const sent = await mailer.send({
    to,
    subject,
    html,
    text: toPlainText(html),
    idempotencyKey: `${order.id}:${kind}`,
    replyTo: job.kind === "admin-new-order" ? order.email || undefined : undefined,
  });
  await db.emailLog.upsert({
    where: { orderId_kind: { orderId: order.id, kind } },
    create: { orderId: order.id, kind, to, subject, provider: mailer.provider, providerId: sent.id },
    update: {},
  });
  return "sent";
}
