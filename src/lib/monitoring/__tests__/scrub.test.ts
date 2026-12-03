import { describe, expect, it } from "vitest";
import { environmentForHost, scrubEvent, scrubText } from "../scrub";

describe("error report scrubbing", () => {
  it("removes emails, phone numbers and tokens from text", () => {
    expect(scrubText("Mail to anna.muster@example.ch failed")).toBe("Mail to [email] failed");
    expect(scrubText("Call +41 44 123 45 67 or 044 123 45 67")).toBe("Call [phone] or [phone]");
    expect(scrubText("/admin/setup?token=abc123&x=1")).toBe("/admin/setup?token=[redacted]&x=1");
    expect(scrubText("/order/OP-2026-00123?t=deadbeef")).toBe("/order/OP-2026-00123?t=[redacted]");
    // Order numbers, prices and ids stay readable.
    expect(scrubText("Order OP-2026-00123 total 70.99 for cart k1a2b3")).toBe(
      "Order OP-2026-00123 total 70.99 for cart k1a2b3",
    );
  });

  it("drops cookies, form bodies, user identity and sensitive headers", () => {
    const event = scrubEvent({
      message: "Checkout failed for anna@example.com",
      user: { id: "x", email: "anna@example.com", ip_address: "1.2.3.4" },
      request: {
        url: "https://onepac.shop/order/OP-1?t=secret",
        cookies: { op_cart: "k123" },
        data: { name: "Anna", email: "anna@example.com" },
        query_string: "t=secret",
        headers: { Cookie: "op_cart=k123", "User-Agent": "Firefox", "CF-Connecting-IP": "1.2.3.4" },
      },
      exception: { values: [{ value: "No customer anna@example.com" }] },
      breadcrumbs: [{ message: "fetch", data: { url: "/admin/setup?token=abc" } }],
    });
    expect(event).toEqual({
      message: "Checkout failed for [email]",
      request: { url: "https://onepac.shop/order/OP-1?t=[redacted]", headers: { "User-Agent": "Firefox" } },
      exception: { values: [{ value: "No customer [email]" }] },
      breadcrumbs: [{ message: "fetch", data: { url: "/admin/setup?token=[redacted]" } }],
    });
  });

  it("finds personal data nested in breadcrumbs and contexts, and URL-encoded", () => {
    const event = scrubEvent({
      contexts: { nextjs: { request_path: "/api/x?email=anna%40example.ch" } },
      breadcrumbs: [
        { message: "", data: { arguments: ["⨯", { message: "Failed for anna@example.ch", stack: "x" }] } },
      ],
    });
    expect(JSON.stringify(event)).not.toMatch(/anna/);
    expect(event.contexts).toEqual({ nextjs: { request_path: "/api/x?email=[email]" } });
  });

  it("tells production from staging in the browser", () => {
    expect(environmentForHost("onepac.shop")).toBe("production");
    expect(environmentForHost("staging.onepac.shop")).toBe("staging");
    expect(environmentForHost("localhost")).toBe("development");
  });
});
