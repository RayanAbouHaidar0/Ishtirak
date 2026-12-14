import { describe, expect, it } from "vitest";
import { createSubscriberSchema } from "./validation";

const validInput = {
  accountNumber: "AC-100",
  name: "Subscriber Example",
  phone: "+961 70 123 456",
  address: "Main Street",
  routeId: "f1e2d3c4-b5a6-4789-8abc-def012345678",
  notes: "",
  planType: "METERED",
  amperage: "",
};

describe("subscriber input validation", () => {
  it("accepts a phone number and normalizes optional values", () => {
    const result = createSubscriberSchema.parse(validInput);

    expect(result).toMatchObject({
      phone: "+961 70 123 456",
      notes: null,
      amperage: null,
    });
  });

  it("rejects malformed or out-of-range phone numbers", () => {
    for (const phone of ["letters only", "123", "+1234567890123456"]) {
      expect(
        createSubscriberSchema.safeParse({ ...validInput, phone }).success
      ).toBe(false);
    }
  });

  it("rejects invalid route IDs and non-positive amperage", () => {
    expect(
      createSubscriberSchema.safeParse({
        ...validInput,
        routeId: "not-a-route",
      }).success
    ).toBe(false);
    expect(
      createSubscriberSchema.safeParse({ ...validInput, amperage: "0" }).success
    ).toBe(false);
  });
});
