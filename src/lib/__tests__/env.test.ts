import { describe, expect, it } from "vitest";
import { parseServerEnv } from "../env";

const base = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
};

describe("parseServerEnv", () => {
  it("accepts the minimal set and treats empty strings as unset", () => {
    const env = parseServerEnv({ ...base, STRIPE_SECRET_KEY: "" });
    expect(env.STRIPE_SECRET_KEY).toBeUndefined();
  });
  it("names missing variables without echoing values", () => {
    const secret = "sk_live_should_never_appear";
    try {
      parseServerEnv({ STRIPE_SECRET_KEY: secret, STRIPE_WEBHOOK_SECRET: "nope" });
      expect.unreachable();
    } catch (e) {
      const msg = (e as Error).message;
      expect(msg).toContain("DATABASE_URL");
      expect(msg).toContain("STRIPE_WEBHOOK_SECRET");
      expect(msg).not.toContain(secret);
    }
  });
});
