/**
 * Launch readiness: what must be true before onepac.shop switches to the new shop.
 * Run with `pnpm launch:check` (or on the server through the migrate image, see docs/launch.md).
 *
 * Every check reports variable NAMES only, never values (rule 5.3).
 * "block" = must be fixed before launch; "warn" = check by hand; "ok" = fine.
 */
import type { PrismaClient } from "@/generated/prisma/client";
import { legal, operator } from "@/content/legal.en";
import { parseSetting } from "@/lib/settings";

export type Level = "ok" | "warn" | "block";
export interface Finding {
  level: Level;
  area: string;
  message: string;
}
export type Target = "production" | "staging";

const ok = (area: string, message: string): Finding => ({ level: "ok", area, message });
const warn = (area: string, message: string): Finding => ({ level: "warn", area, message });
const block = (area: string, message: string): Finding => ({ level: "block", area, message });

type Env = Record<string, string | undefined>;
const has = (env: Env, name: string) => !!env[name]?.trim();

export function checkEnv(env: Env, target: Target): Finding[] {
  const out: Finding[] = [];
  const area = "Environment";
  const required = [
    "DATABASE_URL",
    "NEXT_PUBLIC_SITE_URL",
    "AUTH_SECRET",
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "R2_ACCOUNT_ID",
    "R2_ACCESS_KEY_ID",
    "R2_SECRET_ACCESS_KEY",
    "R2_BUCKET",
    "R2_PUBLIC_URL",
    "RESEND_API_KEY",
    "EMAIL_FROM",
    "ADMIN_ALERT_EMAIL",
  ];
  const missing = required.filter((n) => !has(env, n));
  out.push(
    missing.length
      ? block(area, `Missing: ${missing.join(", ")}`)
      : ok(area, "All required variables are set"),
  );

  if (has(env, "AUTH_SECRET") && env.AUTH_SECRET!.length < 32)
    out.push(block(area, "AUTH_SECRET is shorter than 32 characters"));

  const live = env.STRIPE_SECRET_KEY?.startsWith("sk_live_") || env.STRIPE_SECRET_KEY?.startsWith("rk_live_");
  if (has(env, "STRIPE_SECRET_KEY")) {
    if (target === "production" && !live)
      out.push(block(area, "STRIPE_SECRET_KEY is a test key: production needs the live key"));
    else if (target === "staging" && live)
      out.push(block(area, "STRIPE_SECRET_KEY is a LIVE key on staging: use the test key"));
    else out.push(ok(area, `Stripe ${live ? "live" : "test"} key, as expected for ${target}`));
  }

  if (target === "production") {
    const site = env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
    if (site && site !== "https://onepac.shop")
      out.push(warn(area, "NEXT_PUBLIC_SITE_URL is not https://onepac.shop"));
    if (env.MAIL_DRIVER === "file") out.push(block(area, "MAIL_DRIVER=file: customers would get no emails"));
    if (env.STORAGE_DRIVER === "local") out.push(block(area, "STORAGE_DRIVER=local: files must go to R2"));
    if (env.JOBS_WORKER === "off")
      out.push(warn(area, "JOBS_WORKER=off: make sure another process runs the job workers"));
  }
  if (!has(env, "SENTRY_DSN")) out.push(warn(area, "SENTRY_DSN is not set: server errors won't be reported"));
  else if (env.SENTRY_ENVIRONMENT && env.SENTRY_ENVIRONMENT !== target) {
    out.push(warn(area, `SENTRY_ENVIRONMENT says ${env.SENTRY_ENVIRONMENT}, not ${target}`));
  }
  return out;
}

/** Legal texts and Impressum details (UWG Art. 3(1)(s)). */
export function checkContent(): Finding[] {
  const out: Finding[] = [];
  const area = "Legal";
  for (const doc of [legal.impressum, legal.privacy, legal.terms]) {
    out.push(
      doc.draft
        ? block(area, `${doc.title} is still a draft: OnePac must confirm the text (draft: false)`)
        : ok(area, `${doc.title} confirmed (updated ${doc.updated})`),
    );
    const todos = JSON.stringify(doc).match(/TODO\(onepac\)/g)?.length ?? 0;
    if (todos) out.push(block(area, `${doc.title} still has ${todos} TODO(onepac) placeholder(s)`));
  }
  if (operator.email.endsWith("@yahoo.com") || !operator.email.includes("@")) {
    out.push(block(area, "Impressum email is not a business address"));
  }
  if (!operator.responsible) out.push(warn(area, "Impressum: no responsible person named"));
  if (!operator.phone) out.push(warn(area, "Impressum: no phone number (optional, recommended)"));
  if (!operator.uid)
    out.push(warn(area, "Impressum: no UID / commercial register entry (needed if registered)"));
  return out;
}

export async function checkDatabase(db: PrismaClient): Promise<Finding[]> {
  const out: Finding[] = [];

  // Staff
  const owners = await db.adminUser.count({ where: { role: "OWNER", active: true, totpEnabled: true } });
  out.push(
    owners
      ? ok("Staff", `${owners} owner account(s) with 2FA`)
      : block("Staff", "No active owner account with 2FA: invite one (pnpm admin:invite … OWNER)"),
  );

  // VAT
  const settings = new Map((await db.setting.findMany()).map((s) => [s.key, s.value]));
  const read = <K extends "vat.registered" | "vat.number" | "vat.rateBasisPoints">(key: K) => {
    try {
      return settings.has(key) ? parseSetting(key, settings.get(key)) : undefined;
    } catch {
      return undefined;
    }
  };
  const registered = read("vat.registered");
  if (registered === undefined)
    out.push(warn("VAT", "VAT registration was never set in the admin settings (default: not registered)"));
  else if (registered && !read("vat.number"))
    out.push(block("VAT", "Registered for VAT but no VAT number set"));
  else out.push(ok("VAT", registered ? "VAT registered, number set" : "Not VAT registered"));
  const rate = read("vat.rateBasisPoints");
  if (rate !== undefined && rate !== 810)
    out.push(warn("VAT", `VAT rate is ${rate / 100}% (Swiss standard rate is 8.1%)`));

  // Shipping
  const rates = await db.shippingRate.findMany({ where: { active: true }, include: { zone: true } });
  const swiss = rates.filter((r) => r.zone.countries.includes("CH") && r.method === "SHIPPING");
  out.push(
    swiss.length
      ? ok("Shipping", `${rates.length} active rates, ${swiss.length} for Switzerland`)
      : block("Shipping", "No active shipping rate for Switzerland"),
  );
  if (!rates.some((r) => r.method === "PICKUP")) out.push(warn("Shipping", "No pickup option offered"));

  // Catalogue
  const visible = {
    active: true,
    garment: { active: true },
    design: { active: true, hiddenForLicensing: false },
  };
  const [listings, noImage, noArtwork, licensing, samples] = await Promise.all([
    db.listing.count({ where: visible }),
    db.listing.count({ where: { ...visible, images: { none: {} } } }),
    db.design.count({ where: { active: true, hiddenForLicensing: false, artworkUrl: null } }),
    db.design.count({ where: { hiddenForLicensing: true } }),
    db.design.count({ where: { tags: { has: "sample" } } }),
  ]);
  out.push(
    listings
      ? ok("Catalogue", `${listings} product pages visible`)
      : block("Catalogue", "No visible product pages"),
  );
  if (noImage)
    out.push(warn("Catalogue", `${noImage} visible product pages have no image (R2 import pending?)`));
  if (noArtwork)
    out.push(
      warn(
        "Catalogue",
        `${noArtwork} visible designs have no print-ready artwork (print files use the preview)`,
      ),
    );
  if (licensing) out.push(ok("Catalogue", `${licensing} designs hidden for licensing`));
  if (samples)
    out.push(block("Catalogue", `${samples} sample designs from the seed are still in the catalogue`));

  // Redirects
  const bySource = await db.redirect.groupBy({ by: ["source"], _count: true });
  const woo = bySource.filter((r) => r.source !== "MANUAL").reduce((n, r) => n + r._count, 0);
  out.push(
    woo
      ? ok("Redirects", `${woo} redirects from the old shop`)
      : block("Redirects", "No redirects from the old shop: run the final migration"),
  );

  // Background jobs (pg-boss tables exist once the app has started)
  try {
    const failed = await db.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM pgboss.job WHERE state = 'failed' AND completed_on > now() - interval '7 days'`;
    const n = failed[0]?.n ?? 0;
    out.push(
      n
        ? warn("Jobs", `${n} background jobs failed in the last 7 days (see the admin / Sentry)`)
        : ok("Jobs", "No failed jobs in the last 7 days"),
    );
  } catch {
    out.push(warn("Jobs", "Job queue tables not found: has the app been started on this database?"));
  }
  return out;
}

/** Calls the real services (Stripe, Resend, the site itself). Needs network and the real keys. */
export async function checkOnline(env: Env, fetchImpl: typeof fetch = fetch): Promise<Finding[]> {
  const out: Finding[] = [];
  const site = (env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");
  const get = async (url: string, headers: Record<string, string>) => {
    const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(15_000) });
    return { status: res.status, body: res.ok ? await res.json() : null };
  };

  if (env.STRIPE_SECRET_KEY) {
    const auth = { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}` };
    try {
      const account = await get("https://api.stripe.com/v1/account", auth);
      if (!account.body) out.push(block("Stripe", `Stripe API refused the key (HTTP ${account.status})`));
      else {
        const a = account.body as { charges_enabled?: boolean; payouts_enabled?: boolean };
        out.push(
          a.charges_enabled
            ? ok("Stripe", "Account can take payments")
            : block("Stripe", "Stripe account can't take payments yet (charges_enabled is false)"),
        );
        if (!a.payouts_enabled) out.push(warn("Stripe", "Payouts aren't enabled yet"));
      }
      const hooks = await get("https://api.stripe.com/v1/webhook_endpoints?limit=100", auth);
      const list =
        (hooks.body as { data?: { url: string; status: string; enabled_events: string[] }[] })?.data ?? [];
      const ours = list.find((h) => h.url === `${site}/api/stripe/webhook` && h.status === "enabled");
      if (!ours) out.push(block("Stripe", `No enabled webhook for ${site}/api/stripe/webhook`));
      else if (
        !ours.enabled_events.includes("checkout.session.completed") &&
        !ours.enabled_events.includes("*")
      ) {
        out.push(block("Stripe", "The webhook doesn't send checkout.session.completed"));
      } else out.push(ok("Stripe", "Webhook enabled for checkout.session.completed"));
    } catch (err) {
      out.push(warn("Stripe", `Couldn't reach Stripe: ${(err as Error).message}`));
    }
  }

  if (env.RESEND_API_KEY && env.EMAIL_FROM) {
    const domain = /@([^>\s]+)>?$/.exec(env.EMAIL_FROM)?.[1]?.toLowerCase();
    try {
      const res = await get("https://api.resend.com/domains", {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
      });
      const domains = (res.body as { data?: { name: string; status: string }[] })?.data ?? [];
      const d = domains.find((x) => x.name.toLowerCase() === domain);
      out.push(
        d?.status === "verified"
          ? ok("Email", `Sending domain ${domain} is verified`)
          : block("Email", `Sending domain ${domain ?? "(from EMAIL_FROM)"} is not verified in Resend`),
      );
    } catch (err) {
      out.push(warn("Email", `Couldn't reach Resend: ${(err as Error).message}`));
    }
  }

  if (site) {
    try {
      const res = await fetchImpl(`${site}/api/health`, { signal: AbortSignal.timeout(15_000) });
      out.push(
        res.ok
          ? ok("Site", `${site}/api/health answers`)
          : block("Site", `${site}/api/health answered HTTP ${res.status}`),
      );
    } catch (err) {
      out.push(block("Site", `${site} is not reachable: ${(err as Error).message}`));
    }
  }
  return out;
}

export function summarise(findings: Finding[]) {
  return {
    blockers: findings.filter((f) => f.level === "block").length,
    warnings: findings.filter((f) => f.level === "warn").length,
  };
}
