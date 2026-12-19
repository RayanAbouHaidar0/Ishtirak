"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@/app/generated/prisma/client";
import { requirePermission } from "@/app/lib/auth/session";
import { prisma } from "@/app/lib/prisma";
import {
  changeSubscriptionAmperageInTransaction,
  changeSubscriptionStatusInTransaction,
  createSubscriptionInTransaction,
  listSubscriptions,
  SubscriptionServiceError,
  type SubscriptionPage,
} from "@/app/lib/subscriptions/service";
import {
  changeSubscriptionAmperageSchema,
  createSubscriptionSchema,
  subscriptionEventSchema,
  subscriptionListSchema,
} from "@/app/lib/subscriptions/validation";

export type SubscriptionActionError =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "SUBSCRIBER_NOT_FOUND"
  | "SUBSCRIBER_INACTIVE"
  | "SUBSCRIBER_PLAN_UNSUPPORTED"
  | "NO_LOCKED_TARIFF"
  | "AMPERAGE_UNAVAILABLE"
  | "OPEN_SUBSCRIPTION_EXISTS"
  | "INVALID_TRANSITION"
  | "UNCHANGED"
  | "EFFECTIVE_DATE_ORDER"
  | "FUTURE_EFFECTIVE_DATE"
  | "CONCURRENT_CHANGE"
  | "DATABASE_ERROR";

export type SubscriptionActionResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      error: SubscriptionActionError;
      fieldErrors?: Record<string, string[]>;
    };

const MAX_TRANSACTION_ATTEMPTS = 3;

export async function listSubscriptionsAction(
  input: unknown
): Promise<SubscriptionActionResult<SubscriptionPage>> {
  await requirePermission("subscribers:manage");
  const parsed = subscriptionListSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    return { success: true, data: await listSubscriptions(prisma, parsed.data) };
  } catch (error) {
    console.error("[subscriptions] Could not list subscriptions.", error);
    return { success: false, error: "DATABASE_ERROR" };
  }
}

export async function createSubscriptionAction(
  input: unknown
): Promise<SubscriptionActionResult<{ id: string; subscriberId: string }>> {
  const staff = await requirePermission("subscribers:manage");
  const parsed = createSubscriptionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    const subscription = await withSubscriptionMutation((tx) =>
      createSubscriptionInTransaction(tx, staff.id, parsed.data)
    );
    revalidateSubscriptionPaths(subscription.id);
    return { success: true, data: subscription };
  } catch (error) {
    return mutationFailure(error);
  }
}

export async function changeSubscriptionAmperageAction(
  input: unknown
): Promise<SubscriptionActionResult<{ id: string }>> {
  const staff = await requirePermission("subscribers:manage");
  const parsed = changeSubscriptionAmperageSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    const result = await withSubscriptionMutation((tx) =>
      changeSubscriptionAmperageInTransaction(tx, staff.id, parsed.data)
    );
    revalidateSubscriptionPaths(result.id);
    return { success: true, data: result };
  } catch (error) {
    return mutationFailure(error);
  }
}

export async function changeSubscriptionStatusAction(
  input: unknown
): Promise<SubscriptionActionResult<{ id: string; status: string }>> {
  const staff = await requirePermission("subscribers:manage");
  const parsed = subscriptionEventSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    const result = await withSubscriptionMutation((tx) =>
      changeSubscriptionStatusInTransaction(tx, staff.id, parsed.data)
    );
    revalidateSubscriptionPaths(result.id);
    return { success: true, data: result };
  } catch (error) {
    return mutationFailure(error);
  }
}

async function withSubscriptionMutation<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  for (let attempt = 1; attempt <= MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: "Serializable",
        maxWait: 5_000,
        timeout: 10_000,
      });
    } catch (error) {
      if (getPrismaErrorCode(error) !== "P2034") throw error;
      if (attempt === MAX_TRANSACTION_ATTEMPTS) throw error;
    }
  }
  throw new Error("Subscription transaction retry limit exceeded.");
}

function invalidInput(
  issues: readonly { path: PropertyKey[]; message: string }[]
): SubscriptionActionResult<never> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) {
    const field = issue.path.length > 0 ? issue.path.join(".") : "_form";
    (fieldErrors[field] ??= []).push(issue.message);
  }
  return { success: false, error: "INVALID_INPUT", fieldErrors };
}

function mutationFailure(error: unknown): SubscriptionActionResult<never> {
  if (error instanceof SubscriptionServiceError) {
    return { success: false, error: error.code };
  }
  switch (getPrismaErrorCode(error)) {
    case "P2002":
      if (isOpenSubscriptionConflict(error)) {
        return { success: false, error: "OPEN_SUBSCRIPTION_EXISTS" };
      }
      console.error("[subscriptions] Unexpected unique constraint conflict.", error);
      return { success: false, error: "DATABASE_ERROR" };
    case "P2003":
    case "P2025":
      return { success: false, error: "NOT_FOUND" };
    case "P2034":
      console.error("[subscriptions] Serializable transaction conflict persisted after retries.", error);
      return { success: false, error: "CONCURRENT_CHANGE" };
    default:
      console.error("[subscriptions] Subscription mutation failed.", error);
      return { success: false, error: "DATABASE_ERROR" };
  }
}

function isOpenSubscriptionConflict(error: unknown) {
  const meta = asRecord(asRecord(error)?.meta);
  if (!meta) return false;
  if (isOpenSubscriberConstraint(meta.target)) return true;

  const adapterError = asRecord(meta.driverAdapterError);
  const cause = asRecord(adapterError?.cause);
  const constraint = asRecord(cause?.constraint);
  return isOpenSubscriberConstraint(constraint?.index);
}

function isOpenSubscriberConstraint(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(isOpenSubscriberConstraint);
  if (typeof value !== "string") return false;

  const normalized = value.toLowerCase().replace(/[^a-z]/g, "");
  return normalized === "opensubscriberid" ||
    normalized === "subscriptionsopensubscriberidkey";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null
    ? value as Record<string, unknown>
    : null;
}

function getPrismaErrorCode(error: unknown) {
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

function revalidateSubscriptionPaths(id: string) {
  revalidatePath("/dashboard/subscriptions");
  revalidatePath(`/dashboard/subscriptions/${id}`);
}
