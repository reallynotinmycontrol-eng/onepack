import { describe, expect, it } from "vitest";
import { nextStatuses } from "../orders";

describe("order workflow", () => {
  it("goes Paid → In print → Shipped → Completed for deliveries", () => {
    expect(nextStatuses("PAID", "SHIPPING", "PRODUCTION")).toEqual(["IN_PRINT"]);
    expect(nextStatuses("IN_PRINT", "SHIPPING", "PRODUCTION")).toEqual(["SHIPPED", "PAID"]);
    expect(nextStatuses("SHIPPED", "SHIPPING", "PRODUCTION")).toEqual(["COMPLETED"]);
  });
  it("goes through Ready for pickup for pickups", () => {
    expect(nextStatuses("IN_PRINT", "PICKUP", "PRODUCTION")).toEqual(["READY_FOR_PICKUP", "PAID"]);
    expect(nextStatuses("READY_FOR_PICKUP", "PICKUP", "PRODUCTION")).toEqual(["COMPLETED", "IN_PRINT"]);
  });
  it("leaves cancelling and refunding to the owner", () => {
    expect(nextStatuses("PAID", "SHIPPING", "OWNER")).toEqual(["IN_PRINT", "CANCELLED", "REFUNDED"]);
    expect(nextStatuses("COMPLETED", "SHIPPING", "OWNER")).toEqual(["REFUNDED"]);
    expect(nextStatuses("COMPLETED", "SHIPPING", "PRODUCTION")).toEqual([]);
    expect(nextStatuses("REFUNDED", "SHIPPING", "OWNER")).toEqual([]);
  });
});
