import { z } from "zod";
import { PlanType } from "@/app/generated/prisma/enums";

const blankToNull = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? null : value;

const phoneSchema = z
  .string()
  .trim()
  .min(7, "Enter a valid phone number.")
  .max(32, "Phone number must be 32 characters or fewer.")
  .regex(/^\+?[0-9().\s-]+$/, "Enter a valid phone number.")
  .refine(
    (value) => {
      const digits = value.replace(/\D/g, "");
      return digits.length >= 7 && digits.length <= 15;
    },
    "Phone number must contain 7 to 15 digits."
  );

const subscriberFields = {
  accountNumber: z.string().trim().min(1, "Enter an account number.").max(255),
  name: z.string().trim().min(2, "Enter the subscriber's full name.").max(255),
  phone: phoneSchema,
  address: z.string().trim().min(1, "Enter an address.").max(2_000),
  routeId: z.uuid("Choose a valid route."),
  notes: z.preprocess(
    blankToNull,
    z.string().trim().max(10_000).nullable()
  ),
  planType: z.enum(PlanType),
  amperage: z.preprocess(
    (value) => {
      if (typeof value === "string" && value.trim() === "") return null;
      if (typeof value === "string") return Number(value);
      return value;
    },
    z.number().int().positive().max(1_000).nullable()
  ),
};

export const createSubscriberSchema = z.object(subscriberFields).strict();

export const updateSubscriberSchema = createSubscriberSchema
  .extend({
    id: z.uuid(),
    expectedUpdatedAt: z.iso.datetime(),
  })
  .strict();

export const subscriberIdSchema = z.object({ id: z.uuid() }).strict();

export const subscriberStatusSchema = z
  .object({
    id: z.uuid(),
    active: z.boolean(),
  })
  .strict();

export const subscriberListSchema = z
  .object({
    search: z.string().trim().max(100).default(""),
    routeId: z.preprocess(blankToNull, z.uuid().nullable()).default(null),
    status: z.enum(["ALL", "ACTIVE", "INACTIVE"]).default("ALL"),
    page: z.number().int().positive().max(100_000).default(1),
  })
  .strict();

export type CreateSubscriberInput = z.infer<typeof createSubscriberSchema>;
export type UpdateSubscriberInput = z.infer<typeof updateSubscriberSchema>;
export type SubscriberListInput = z.infer<typeof subscriberListSchema>;
