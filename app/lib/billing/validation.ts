import { z } from "zod";

const blankToNull = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? null : value;

const billingMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose a valid billing month.")
  .refine((value) => {
    const date = new Date(`${value}-01T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 7) === value;
  }, "Choose a valid billing month.");

export const billingListSchema = z.object({
  search: z.string().trim().max(100).default(""),
  routeId: z.preprocess(blankToNull, z.uuid().nullable()).default(null),
  billingMonth: z.preprocess(blankToNull, billingMonthSchema.nullable()).default(null),
  status: z.enum(["ALL", "UNPAID", "PARTIALLY_PAID", "PAID"]).default("ALL"),
  page: z.number().int().positive().max(100_000).default(1),
}).strict();

export const generateBillsSchema = z.object({
  billingMonth: billingMonthSchema,
}).strict();

export const billIdSchema = z.object({
  id: z.uuid(),
}).strict();

export type BillingListInput = z.infer<typeof billingListSchema>;
export type GenerateBillsInput = z.infer<typeof generateBillsSchema>;
