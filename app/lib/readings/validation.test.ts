import { describe, expect, it } from "vitest";
import { createReadingSchema, readingListSchema } from "./validation";

const validInput = {
  subscriberId: "f1e2d3c4-b5a6-4789-8abc-def012345678",
  billingMonth: "2026-12",
  readingDate: "2026-12-19",
  previousReading: "125",
  currentReading: "150",
  notes: "",
};

describe("reading validation", () => {
  it("accepts a valid reading and converts meter values", () => {
    expect(createReadingSchema.parse(validInput)).toEqual({
      ...validInput,
      previousReading: 125,
      currentReading: 150,
      notes: null,
    });
  });

  it("allows notes to be omitted", () => {
    const withoutNotes = {
      subscriberId: validInput.subscriberId,
      billingMonth: validInput.billingMonth,
      readingDate: validInput.readingDate,
      previousReading: validInput.previousReading,
      currentReading: validInput.currentReading,
    };
    expect(createReadingSchema.parse(withoutNotes).notes).toBeNull();
  });

  it("rejects decreasing, negative, and non-integer meter readings", () => {
    expect(createReadingSchema.safeParse({
      ...validInput,
      previousReading: "151",
      currentReading: "150",
    }).success).toBe(false);
    expect(createReadingSchema.safeParse({
      ...validInput,
      previousReading: "-1",
    }).success).toBe(false);
    expect(createReadingSchema.safeParse({
      ...validInput,
      currentReading: "150.5",
    }).success).toBe(false);
  });

  it("rejects invalid calendar values and malformed billing periods", () => {
    expect(createReadingSchema.safeParse({
      ...validInput,
      readingDate: "2026-02-30",
    }).success).toBe(false);
    expect(createReadingSchema.safeParse({
      ...validInput,
      billingMonth: "2026-13",
    }).success).toBe(false);
    expect(readingListSchema.safeParse({
      billingMonth: "2026-00",
    }).success).toBe(false);
  });

  it("defaults directory filters and rejects unexpected fields", () => {
    expect(readingListSchema.parse({})).toEqual({
      search: "",
      routeId: null,
      billingMonth: null,
      page: 1,
    });
    expect(readingListSchema.safeParse({ extra: true }).success).toBe(false);
  });
});
