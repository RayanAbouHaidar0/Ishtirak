"use server";

import type { ZodIssue } from "zod";
import type { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/app/lib/prisma";
import { requirePermission } from "@/app/lib/auth/session";
import {
  createRouteInTransaction,
  deleteRouteInTransaction,
  listRoutesWithCounts,
  lockRoutesForMutation,
  reorderRoutesInTransaction,
  RouteServiceError,
  setRouteActiveInTransaction,
  updateRouteInTransaction,
  type RouteView,
} from "@/app/lib/routes/service";
import {
  createRouteSchema,
  reorderRoutesSchema,
  routeIdSchema,
  updateRouteSchema,
} from "@/app/lib/routes/validation";

export type RouteActionError =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "DUPLICATE_NAME"
  | "HAS_SUBSCRIBERS"
  | "INVALID_ORDER"
  | "CONCURRENT_CHANGE"
  | "DATABASE_ERROR";

export type RouteActionResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      error: RouteActionError;
      fieldErrors?: Record<string, string[]>;
    };

const MAX_TRANSACTION_ATTEMPTS = 3;

export async function listRoutesAction(): Promise<
  RouteActionResult<RouteView[]>
> {
  await requirePermission("routes:manage");

  try {
    return { success: true, data: await listRoutesWithCounts(prisma) };
  } catch {
    return { success: false, error: "DATABASE_ERROR" };
  }
}

export async function createRouteAction(
  input: unknown
): Promise<RouteActionResult<RouteView>> {
  const staff = await requirePermission("routes:manage");
  const parsed = createRouteSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    const data = await withRouteMutation((tx) =>
      createRouteInTransaction(tx, staff.id, parsed.data)
    );
    return { success: true, data };
  } catch (error) {
    return mutationFailure(error);
  }
}

export async function updateRouteAction(
  input: unknown
): Promise<RouteActionResult<RouteView>> {
  const staff = await requirePermission("routes:manage");
  const parsed = updateRouteSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    const data = await withRouteMutation((tx) =>
      updateRouteInTransaction(tx, staff.id, parsed.data)
    );
    return { success: true, data };
  } catch (error) {
    return mutationFailure(error);
  }
}

export async function activateRouteAction(
  input: unknown
): Promise<RouteActionResult<RouteView>> {
  return setRouteActiveAction(input, true);
}

export async function deactivateRouteAction(
  input: unknown
): Promise<RouteActionResult<RouteView>> {
  return setRouteActiveAction(input, false);
}

export async function deleteRouteAction(
  input: unknown
): Promise<RouteActionResult<{ id: string }>> {
  const staff = await requirePermission("routes:manage");
  const parsed = routeIdSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    const data = await withRouteMutation((tx) =>
      deleteRouteInTransaction(tx, staff.id, parsed.data.id)
    );
    return { success: true, data };
  } catch (error) {
    return mutationFailure(error);
  }
}

export async function reorderRoutesAction(
  input: unknown
): Promise<RouteActionResult<RouteView[]>> {
  const staff = await requirePermission("routes:manage");
  const parsed = reorderRoutesSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    const data = await withRouteMutation((tx) =>
      reorderRoutesInTransaction(tx, staff.id, parsed.data)
    );
    return { success: true, data };
  } catch (error) {
    return mutationFailure(error);
  }
}

async function setRouteActiveAction(
  input: unknown,
  active: boolean
): Promise<RouteActionResult<RouteView>> {
  const staff = await requirePermission("routes:manage");
  const parsed = routeIdSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    const data = await withRouteMutation((tx) =>
      setRouteActiveInTransaction(tx, staff.id, parsed.data.id, active)
    );
    return { success: true, data };
  } catch (error) {
    return mutationFailure(error);
  }
}

async function withRouteMutation<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  for (let attempt = 1; attempt <= MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          await lockRoutesForMutation(tx);
          return operation(tx);
        },
        { isolationLevel: "Serializable", maxWait: 5_000, timeout: 10_000 }
      );
    } catch (error) {
      if (getPrismaErrorCode(error) !== "P2034") throw error;
      if (attempt === MAX_TRANSACTION_ATTEMPTS) throw error;
    }
  }

  throw new Error("Route transaction retry limit exceeded.");
}

function invalidInput(issues: readonly ZodIssue[]): RouteActionResult<never> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) {
    const field = issue.path.length > 0 ? issue.path.join(".") : "_form";
    (fieldErrors[field] ??= []).push(issue.message);
  }
  return { success: false, error: "INVALID_INPUT", fieldErrors };
}

function mutationFailure(error: unknown): RouteActionResult<never> {
  if (error instanceof RouteServiceError) {
    return { success: false, error: error.code };
  }

  switch (getPrismaErrorCode(error)) {
    case "P2002":
      return { success: false, error: "DUPLICATE_NAME" };
    case "P2003":
      return { success: false, error: "HAS_SUBSCRIBERS" };
    case "P2025":
      return { success: false, error: "NOT_FOUND" };
    case "P2034":
      return { success: false, error: "CONCURRENT_CHANGE" };
    default:
      return { success: false, error: "DATABASE_ERROR" };
  }
}

function getPrismaErrorCode(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }
  return undefined;
}