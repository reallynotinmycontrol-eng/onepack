import { Column, Heading, Link, Row, Section, Text } from "@react-email/components";
import { t } from "@/content/strings";
import { formatChf } from "@/lib/money";
import { brand, buttonStyle, EmailLayout, headingStyle, textStyle } from "./layout";

/** The order data the emails need (plain, no Prisma types). */
export interface EmailOrder {
  number: string;
  name: string;
  email: string;
  url: string;
  fulfilment: "SHIPPING" | "PICKUP";
  address: string[];
  items: { title: string; detail: string; quantity: number; lineTotalRappen: number }[];
  subtotalRappen: number;
  shippingRappen: number;
  shippingName: string;
  totalRappen: number;
  vatLine: string;
  trackingNumber: string | null;
  lowDpi: boolean;
}

function Items({ order }: { order: EmailOrder }) {
  const row = (label: string, value: string, strong = false) => (
    <Row>
      <Column style={{ ...textStyle, margin: "0 0 4px", fontWeight: strong ? 700 : 400 }}>{label}</Column>
      <Column align="right" style={{ ...textStyle, margin: "0 0 4px", fontWeight: strong ? 700 : 400 }}>
        {value}
      </Column>
    </Row>
  );
  return (
    <Section style={{ borderTop: `1px solid ${brand.border}`, paddingTop: 12, marginBottom: 12 }}>
      {order.items.map((i, n) => (
        <Row key={n} style={{ marginBottom: 8 }}>
          <Column>
            <Text style={{ ...textStyle, margin: 0, fontWeight: 700 }}>{i.title}</Text>
            <Text style={{ ...textStyle, margin: 0, fontSize: 13, color: brand.muted }}>
              {i.detail} · {i.quantity} ×
            </Text>
          </Column>
          <Column align="right" style={{ ...textStyle, margin: 0 }}>
            {formatChf(i.lineTotalRappen)}
          </Column>
        </Row>
      ))}
      <Section style={{ borderTop: `1px solid ${brand.border}`, paddingTop: 8 }}>
        {row(t.cart.subtotal, formatChf(order.subtotalRappen))}
        {row(
          `${t.cart.shipping} (${order.shippingName})`,
          order.shippingRappen === 0 ? t.cart.free : formatChf(order.shippingRappen),
        )}
        {row(t.cart.total, formatChf(order.totalRappen), true)}
      </Section>
      <Text style={{ fontSize: 12, color: brand.muted, margin: "4px 0 0" }}>{order.vatLine}</Text>
    </Section>
  );
}

function Delivery({ order }: { order: EmailOrder }) {
  return (
    <>
      <Heading as="h2" style={{ ...headingStyle, fontSize: 17 }}>
        {t.order.delivery}
      </Heading>
      <Text style={textStyle}>
        {order.fulfilment === "PICKUP"
          ? t.order.pickupAt
          : order.address.map((line, i) => (
              <span key={i}>
                {line}
                <br />
              </span>
            ))}
      </Text>
    </>
  );
}

export function OrderConfirmationEmail({ order, intro }: { order: EmailOrder; intro: string }) {
  return (
    <EmailLayout preview={t.emails.confirmation.preview(order.number)}>
      <Heading style={headingStyle}>{t.emails.confirmation.heading(order.name.split(" ")[0] || "")}</Heading>
      <Text style={textStyle}>{intro}</Text>
      <Text style={textStyle}>{t.emails.confirmation.number(order.number)}</Text>
      {order.lowDpi && (
        <Text style={{ ...textStyle, fontSize: 13, color: brand.muted }}>{t.emails.lowDpi}</Text>
      )}
      <Items order={order} />
      <Delivery order={order} />
      <Section style={{ margin: "8px 0 20px" }}>
        <Link href={order.url} style={buttonStyle}>
          {t.emails.viewOrder}
        </Link>
      </Section>
    </EmailLayout>
  );
}

export type StatusKind = "READY_FOR_PICKUP" | "SHIPPED" | "CANCELLED" | "REFUNDED";

export function OrderStatusEmail({
  order,
  status,
  intro,
}: {
  order: EmailOrder;
  status: StatusKind;
  intro: string;
}) {
  const copy = t.emails.status[status];
  return (
    <EmailLayout preview={copy.subject(order.number)}>
      <Heading style={headingStyle}>{copy.heading}</Heading>
      <Text style={textStyle}>{intro}</Text>
      <Text style={textStyle}>{t.emails.confirmation.number(order.number)}</Text>
      {status === "SHIPPED" && order.trackingNumber && (
        <Text style={textStyle}>{t.order.tracking(order.trackingNumber)}</Text>
      )}
      <Section style={{ margin: "8px 0 20px" }}>
        <Link href={order.url} style={buttonStyle}>
          {t.emails.viewOrder}
        </Link>
      </Section>
    </EmailLayout>
  );
}

export function AdminNewOrderEmail({ order, adminUrl }: { order: EmailOrder; adminUrl: string }) {
  return (
    <EmailLayout preview={t.emails.admin.subject(order.number, formatChf(order.totalRappen))}>
      <Heading style={headingStyle}>
        {t.emails.admin.subject(order.number, formatChf(order.totalRappen))}
      </Heading>
      <Text style={textStyle}>
        {order.name} · {order.email} ·{" "}
        {order.fulfilment === "PICKUP" ? t.emails.admin.pickup : order.address.at(-1)}
      </Text>
      {order.lowDpi && <Text style={{ ...textStyle, fontWeight: 700 }}>{t.emails.admin.lowDpi}</Text>}
      <Items order={order} />
      <Section style={{ margin: "8px 0 20px" }}>
        <Link href={adminUrl} style={buttonStyle}>
          {t.emails.admin.open}
        </Link>
      </Section>
    </EmailLayout>
  );
}
