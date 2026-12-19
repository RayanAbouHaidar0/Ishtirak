import { describe, expect, it } from "vitest";
import {
  billIdSchema,
  billingListSchema,
  generateBillsSchema,
} from "./validation";

describe("billing validation", () => {
  it("defaults the directory filters", () => {
    expect(billingListSchema.parse({})).toEqual({
      search: "",
      routeId: null,
      billingMonth: null,
      status: "ALL",
      page: 1,
    });
  });

  it("accepts valid monthly bill generation input", () => {
    expect(generateBillsSchema.parse({ billingMonth: "2026-12" })).toEqual({
      billingMonth: "2026-12",
    });
  });

  it("rejects malformed or impossible billing months", () => {
    for (const billingMonth of ["2026-00", "2026-13", "2026-2", "2026-02-01"]) {
      expect(generateBillsSchema.safeParse({ billingMonth }).success).toBe(false);
    }
  });

  it("rejects invalid filters and bill identifiers", () => {
    expect(billingListSchema.safeParse({ status: "PAID-ish" }).success).toBe(false);
    expect(billingListSchema.safeParse({ routeId: "not-an-id" }).success).toBe(false);
    expect(billIdSchema.safeParse({ id: "not-an-id" }).success).toBe(false);
  });
});
