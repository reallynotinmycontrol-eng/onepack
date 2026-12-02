import { Body, Container, Head, Hr, Html, Preview, Section, Text } from "@react-email/components";
import type { ReactNode } from "react";
import { t } from "@/content/strings";

// Email clients don't support CSS variables: the brand tokens are repeated here as hex values.
export const brand = {
  bg: "#f6f1e7",
  surface: "#fbf8f2",
  ink: "#1a1a1a",
  muted: "#5a564e",
  green: "#1f3d2b",
  border: "#d9cfbb",
} as const;

const font = "Helvetica, Arial, sans-serif";

/** Shared frame: wordmark, content card, and the Impressum details every email carries. */
export function EmailLayout({ preview, children }: { preview: string; children: ReactNode }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body
        style={{
          backgroundColor: brand.bg,
          fontFamily: font,
          color: brand.ink,
          margin: 0,
          padding: "24px 0",
        }}
      >
        <Container style={{ maxWidth: 560, margin: "0 auto", padding: "0 16px" }}>
          <Text
            style={{
              fontSize: 24,
              fontWeight: 800,
              color: brand.green,
              letterSpacing: "-0.5px",
              margin: "0 0 16px",
            }}
          >
            ONE·PAC
          </Text>
          <Section style={{ backgroundColor: brand.surface, borderRadius: 12, padding: "24px 24px 8px" }}>
            {children}
          </Section>
          <Hr style={{ borderColor: brand.border, margin: "24px 0 12px" }} />
          <Text style={{ fontSize: 12, lineHeight: "18px", color: brand.muted, margin: 0 }}>
            {t.brand.name} · {t.footer.address}
            <br />
            {t.pages.contact.email}
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

export const textStyle = { fontSize: 15, lineHeight: "22px", margin: "0 0 12px" } as const;
export const headingStyle = {
  fontSize: 22,
  lineHeight: "28px",
  color: brand.green,
  margin: "0 0 12px",
  fontWeight: 700,
} as const;
export const buttonStyle = {
  backgroundColor: brand.green,
  color: brand.surface,
  borderRadius: 999,
  padding: "12px 24px",
  fontWeight: 700,
  fontSize: 15,
  textDecoration: "none",
  display: "inline-block",
} as const;
