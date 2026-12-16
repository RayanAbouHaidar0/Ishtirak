import { z } from "zod";

const effectiveDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid effective date.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Choose a valid effective date.");

export const subscriptionListSchema = z.object({
  search: z.string().trim().max(100).default(""),
  status: z.enum(["ALL", "ACTIVE", "SUSPENDED", "TERMINATED"]).default("ALL"),
  page: z.number().int().positive().max(100_000).default(1),
}).strict();

export const createSubscriptionSchema = z.object({
  subscriberId: z.uuid(),
  tariffAmpPriceId: z.uuid(),
  effectiveDate: effectiveDateSchema,
}).strict();

export const changeSubscriptionAmperageSchema = z.object({
  subscriptionId: z.uuid(),
  tariffAmpPriceId: z.uuid(),
  effectiveDate: effectiveDateSchema,
}).strict();

export const subscriptionEventSchema = z.object({
  subscriptionId: z.uuid(),
  operation: z.enum(["SUSPEND", "REACTIVATE", "TERMINATE"]),
  effectiveDate: effectiveDateSchema,
}).strict();

export type SubscriptionListInput = z.infer<typeof subscriptionListSchema>;
export type CreateSubscriptionInput = z.infer<typeof createSubscriptionSchema>;
export type ChangeSubscriptionAmperageInput = z.infer<typeof changeSubscriptionAmperageSchema>;
export type SubscriptionEventInput = z.infer<typeof subscriptionEventSchema>;
