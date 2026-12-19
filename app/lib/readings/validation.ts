import { z } from "zod";

const blankToNull = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? null : value;

const calendarDate = (value: string) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const readingDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid reading date.")
  .refine(calendarDate, "Choose a valid reading date.");

const billingMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose a valid billing month.")
  .refine((value) => calendarDate(`${value}-01`), "Choose a valid billing month.");

const meterReadingSchema = z.preprocess(
  (value) => {
    if (typeof value === "string" && value.trim() !== "") return Number(value);
    return value;
  },
  z.number().int().min(0, "Reading must be zero or greater.")
    .max(2_147_483_647, "Reading is too large.")
);

export const readingListSchema = z.object({
  search: z.string().trim().max(100).default(""),
  routeId: z.preprocess(blankToNull, z.uuid().nullable()).default(null),
  billingMonth: z.preprocess(blankToNull, billingMonthSchema.nullable()).default(null),
  page: z.number().int().positive().max(100_000).default(1),
}).strict();

export const createReadingSchema = z.object({
  subscriberId: z.uuid("Select a valid subscriber."),
  billingMonth: billingMonthSchema,
  readingDate: readingDateSchema,
  previousReading: meterReadingSchema,
  currentReading: meterReadingSchema,
  notes: z.preprocess(
    blankToNull,
    z.string().trim().max(10_000, "Notes must be 10,000 characters or fewer.").nullable()
  ).default(null),
}).strict().refine(
  (input) => input.currentReading >= input.previousReading,
  {
    path: ["currentReading"],
    message: "Current reading cannot be lower than previous reading.",
  }
);

export type ReadingListInput = z.infer<typeof readingListSchema>;
export type CreateReadingInput = z.infer<typeof createReadingSchema>;
