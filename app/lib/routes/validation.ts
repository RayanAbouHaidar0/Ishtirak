import { z } from "zod";

const routeNameSchema = z.string().trim().min(1).max(255);
const routeDescriptionSchema = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() === "" ? null : value,
  z.string().trim().max(10_000).nullable()
);

export const routeIdSchema = z.object({ id: z.uuid() }).strict();

export const createRouteSchema = z
  .object({
    name: routeNameSchema,
    description: routeDescriptionSchema.optional(),
  })
  .strict();

export const updateRouteSchema = z
  .object({
    id: z.uuid(),
    name: routeNameSchema.optional(),
    description: routeDescriptionSchema.optional(),
  })
  .strict()
  .refine(
    ({ name, description }) => name !== undefined || description !== undefined,
    { message: "At least one route field must be provided." }
  );

export const reorderRoutesSchema = z
  .object({
    routeIds: z.array(z.uuid()).refine(
      (routeIds) => new Set(routeIds).size === routeIds.length,
      { message: "Route IDs must not contain duplicates." }
    ),
  })
  .strict();

export type CreateRouteInput = z.infer<typeof createRouteSchema>;
export type UpdateRouteInput = z.infer<typeof updateRouteSchema>;
export type ReorderRoutesInput = z.infer<typeof reorderRoutesSchema>;