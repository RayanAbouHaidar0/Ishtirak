import { z } from "zod";

const moneySchema = z
  .string()
  .trim()
  .regex(/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/, "Enter a valid amount with up to 2 decimal places.")
  .refine((amount) => amount.replace(".", "").replace(/^0+/, "") !== "", "Payment must be greater than zero.");

export const paymentListSchema = z.object({
  search: z.string().trim().max(100).default(""),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
}).strict();

export const payableBillSearchSchema = z.object({
  search: z.string().trim().min(2).max(100),
}).strict();

export const recordPaymentSchema = z.object({
  clientUuid: z.uuid(),
  billId: z.uuid(),
  amount: moneySchema,
}).strict();

export const paymentIdSchema = z.object({
  id: z.uuid(),
}).strict();

export type PaymentListInput = z.infer<typeof paymentListSchema>;
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;
