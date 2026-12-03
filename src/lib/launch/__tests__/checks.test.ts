import { describe, expect, it } from "vitest";
import { checkContent, checkEnv, checkOnline, summarise, type Finding } from "../checks";

const levels = (f: Finding[]) => f.map((x) => `${x.level}: ${x.message}`);

const prodEnv = {
  DATABASE_URL: "postgresql://u:p@db/onepac",
  NEXT_PUBLIC_SITE_URL: "https://onepac.shop",
  AUTH_SECRET: "x".repeat(40),
  STRIPE_SECRET_KEY: "sk_live_abc",
  STRIPE_WEBHOOK_SECRET: "whsec_abc",
  R2_ACCOUNT_ID: "a",
  R2_ACCESS_KEY_ID: "b",
  R2_SECRET_ACCESS_KEY: "c",
  R2_BUCKET: "onepac",
  R2_PUBLIC_URL: "https://files.onepac.shop",
  RESEND_API_KEY: "re_abc",
  EMAIL_FROM: "ONE·PAC <orders@onepac.shop>",
  ADMIN_ALERT_EMAIL: "shop@onepac.shop",
  SENTRY_DSN: "https://k@o1.ingest.sentry.io/1",
  SENTRY_ENVIRONMENT: "production",
};

describe("launch check: environment", () => {
  it("passes a complete production setup", () => {
    expect(summarise(checkEnv(prodEnv, "production"))).toEqual({ blockers: 0, warnings: 0 });
  });

  it("names what's missing, never the values", () => {
    const f = checkEnv({ ...prodEnv, RESEND_API_KEY: "", R2_BUCKET: undefined }, "production");
    expect(levels(f)).toContain("block: Missing: R2_BUCKET, RESEND_API_KEY");
    expect(JSON.stringify(checkEnv(prodEnv, "production"))).not.toContain("sk_live_abc");
  });

  it("wants the live Stripe key in production and the test key on staging", () => {
    expect(summarise(checkEnv({ ...prodEnv, STRIPE_SECRET_KEY: "sk_test_x" }, "production")).blockers).toBe(
      1,
    );
    expect(summarise(checkEnv({ ...prodEnv, SENTRY_ENVIRONMENT: "staging" }, "staging")).blockers).toBe(1);
    expect(
      summarise(
        checkEnv({ ...prodEnv, STRIPE_SECRET_KEY: "sk_test_x", SENTRY_ENVIRONMENT: "staging" }, "staging"),
      ),
    ).toEqual({ blockers: 0, warnings: 0 });
  });

  it("refuses the development mail and file drivers in production", () => {
    const f = checkEnv({ ...prodEnv, MAIL_DRIVER: "file", STORAGE_DRIVER: "local" }, "production");
    expect(summarise(f).blockers).toBe(2);
  });
});

describe("launch check: legal texts", () => {
  it("blocks while the legal pages are drafts", () => {
    // The texts ship as drafts until OnePac confirms them.
    expect(levels(checkContent())).toContain(
      "block: Privacy policy is still a draft: OnePac must confirm the text (draft: false)",
    );
  });
});

describe("launch check: online", () => {
  const site = "https://onepac.shop";
  function fakeFetch(routes: Record<string, { status?: number; body?: unknown }>): typeof fetch {
    return (async (input: string | URL | Request) => {
      const url = String(input);
      const hit = Object.entries(routes).find(([k]) => url.startsWith(k))?.[1];
      if (!hit) throw new Error(`unexpected ${url}`);
      const status = hit.status ?? 200;
      return new Response(JSON.stringify(hit.body ?? {}), { status });
    }) as typeof fetch;
  }

  it("confirms Stripe, the webhook, the email domain and the site", async () => {
    const f = await checkOnline(
      prodEnv,
      fakeFetch({
        "https://api.stripe.com/v1/account": { body: { charges_enabled: true, payouts_enabled: true } },
        "https://api.stripe.com/v1/webhook_endpoints": {
          body: {
            data: [
              {
                url: `${site}/api/stripe/webhook`,
                status: "enabled",
                enabled_events: ["checkout.session.completed"],
              },
            ],
          },
        },
        "https://api.resend.com/domains": { body: { data: [{ name: "onepac.shop", status: "verified" }] } },
        [`${site}/api/health`]: { body: { ok: true } },
      }),
    );
    expect(summarise(f)).toEqual({ blockers: 0, warnings: 0 });
  });

  it("blocks on a missing webhook, an unverified domain and a down site", async () => {
    const f = await checkOnline(
      prodEnv,
      fakeFetch({
        "https://api.stripe.com/v1/account": { body: { charges_enabled: true, payouts_enabled: true } },
        "https://api.stripe.com/v1/webhook_endpoints": { body: { data: [] } },
        "https://api.resend.com/domains": { body: { data: [{ name: "onepac.shop", status: "pending" }] } },
        [`${site}/api/health`]: { status: 503 },
      }),
    );
    expect(levels(f).filter((l) => l.startsWith("block"))).toEqual([
      `block: No enabled webhook for ${site}/api/stripe/webhook`,
      "block: Sending domain onepac.shop is not verified in Resend",
      `block: ${site}/api/health answered HTTP 503`,
    ]);
  });
});
