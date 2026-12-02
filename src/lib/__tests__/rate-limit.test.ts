import { describe, expect, it } from "vitest";
import { clientIp, rateLimit } from "../rate-limit";

describe("rateLimit", () => {
  it("allows up to the limit per window, then resets", () => {
    const t = 1_000_000;
    const results = Array.from({ length: 4 }, () => rateLimit("ip-a", 3, 1000, t));
    expect(results).toEqual([true, true, true, false]);
    expect(rateLimit("ip-b", 3, 1000, t)).toBe(true);
    expect(rateLimit("ip-a", 3, 1000, t + 1001)).toBe(true);
  });
});

describe("clientIp", () => {
  it("prefers Cloudflare's header", () => {
    expect(clientIp(new Headers({ "cf-connecting-ip": "1.2.3.4", "x-forwarded-for": "9.9.9.9" }))).toBe(
      "1.2.3.4",
    );
    expect(clientIp(new Headers({ "x-forwarded-for": "5.6.7.8, 10.0.0.1" }))).toBe("5.6.7.8");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});
