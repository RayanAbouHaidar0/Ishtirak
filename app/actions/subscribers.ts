"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@/app/generated/prisma/client";
import { requirePermission } from "@/app/lib/auth/session";
import { prisma } from "@/app/lib/prisma";
import {
  createSubscriberInTransaction,
  listSubscribers,
  setSubscriberActiveInTransaction,
  SubscriberServiceError,
  updateSubscriberInTransaction,
  type SubscriberPage,
  type SubscriberStatusView,
} from "@/app/lib/subscribers/service";
import {
  createSubscriberSchema,
  subscriberListSchema,
  subscriberStatusSchema,
  updateSubscriberSchema,
} from "@/app/lib/subscribers/validation";

export type SubscriberActionError =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "ROUTE_NOT_FOUND"
  | "DUPLICATE_ACCOUNT_NUMBER"
  | "UNCHANGED"
  | "ROUTE_POSITION_EXHAUSTED"
  | "CONCURRENT_CHANGE"
  | "DATABASE_ERROR";

export type SubscriberActionResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      error: SubscriberActionError;
      fieldErrors?: Record<string, string[]>;
    };

const MAX_TRANSACTION_ATTEMPTS = 3;

export async function listSubscribersAction(
  input: unknown
): Promise<SubscriberActionResult<SubscriberPage>> {
  await requirePermission("subscribers:manage");
  const parsed = subscriberListSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    return { success: true, data: await listSubscribers(prisma, parsed.data) };
  } catch (error) {
    console.error("[subscribers] Could not list subscribers.", error);
    return { success: false, error: "DATABASE_ERROR" };
  }
}

export async function createSubscriberAction(
  input: unknown
): Promise<SubscriberActionResult<{ id: string }>> {
  const staff = await requirePermission("subscribers:manage");
  const parsed = createSubscriberSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    const subscriber = await withSubscriberMutation((tx) =>
      createSubscriberInTransaction(tx, staff.id, parsed.data)
    );
    revalidatePath("/dashboard/subscribers");
    return { success: true, data: { id: subscriber.id } };
  } catch (error) {
    return mutationFailure(error);
  }
}

export async function updateSubscriberAction(
  input: unknown
): Promise<SubscriberActionResult<{ id: string }>> {
  const staff = await requirePermission("subscribers:manage");
  const parsed = updateSubscriberSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    const subscriber = await withSubscriberMutation((tx) =>
      updateSubscriberInTransaction(tx, staff.id, parsed.data)
    );
    revalidateSubscriberPaths(subscriber.id);
    return { success: true, data: { id: subscriber.id } };
  } catch (error) {
    return mutationFailure(error);
  }
}

export async function setSubscriberActiveAction(
  input: unknown
): Promise<SubscriberActionResult<SubscriberStatusView>> {
  const staff = await requirePermission("subscribers:manage");
  const parsed = subscriberStatusSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    const subscriber = await withSubscriberMutation((tx) =>
      setSubscriberActiveInTransaction(
        tx,
        staff.id,
        parsed.data.id,
        parsed.data.active
      )
    );
    revalidateSubscriberPaths(subscriber.id);
    return { success: true, data: subscriber };
  } catch (error) {
    return mutationFailure(error);
  }
}

async function withSubscriberMutation<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  for (let attempt = 1; attempt <= MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
    try {
      return await prisma.$transaction(
        operation,
        { isolationLevel: "Serializable", maxWait: 5_000, timeout: 10_000 }
      );
    } catch (error) {
      if (!isRetryableMutationConflict(error)) throw error;
      if (attempt === MAX_TRANSACTION_ATTEMPTS) throw error;
    }
  }

  throw new Error("Subscriber transaction retry limit exceeded.");
}

function invalidInput(
  issues: readonly { path: PropertyKey[]; message: string }[]
): SubscriberActionResult<never> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) {
    const field = issue.path.length > 0 ? issue.path.join(".") : "_form";
    (fieldErrors[field] ??= []).push(issue.message);
  }
  return { success: false, error: "INVALID_INPUT", fieldErrors };
}

function mutationFailure(error: unknown): SubscriberActionResult<never> {
  if (error instanceof SubscriberServiceError) {
    return { success: false, error: error.code };
  }

  switch (getPrismaErrorCode(error)) {
    case "P2002":
      if (isDuplicateAccountNumber(error)) {
        return { success: false, error: "DUPLICATE_ACCOUNT_NUMBER" };
      }
      if (isRoutePositionConflict(error)) {
        console.error("[subscribers] Route position conflict persisted after retries.", error);
        return { success: false, error: "CONCURRENT_CHANGE" };
      }
      console.error("[subscribers] Unexpected unique constraint conflict.", error);
      return { success: false, error: "DATABASE_ERROR" };
    case "P2003":
      return { success: false, error: "ROUTE_NOT_FOUND" };
    case "P2025":
      return { success: false, error: "NOT_FOUND" };
    case "P2034":
      console.error("[subscribers] Serializable transaction conflict persisted after retries.", error);
      return { success: false, error: "CONCURRENT_CHANGE" };
    default:
      console.error("[subscribers] Subscriber mutation failed.", error);
      return { success: false, error: "DATABASE_ERROR" };
  }
}

function isDuplicateAccountNumber(error: unknown) {
  const meta = asRecord(asRecord(error)?.meta);
  if (!meta) return false;
  if (isAccountNumberConstraint(meta.target)) return true;

  const adapterError = asRecord(meta.driverAdapterError);
  const cause = asRecord(adapterError?.cause);
  const constraint = asRecord(cause?.constraint);
  return isAccountNumberConstraint(constraint?.index);
}

function isAccountNumberConstraint(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some(isAccountNumberConstraint);
  }
  if (typeof value !== "string") return false;

  const normalized = value.toLowerCase().replace(/[^a-z]/g, "");
  return normalized === "code" || normalized === "subscriberscodekey";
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

function isRetryableMutationConflict(error: unknown) {
  if (getPrismaErrorCode(error) === "P2034") return true;
  return getPrismaErrorCode(error) === "P2002" && isRoutePositionConflict(error);
}

function isRoutePositionConflict(error: unknown) {
  const meta = error && typeof error === "object" && "meta" in error
    ? error.meta
    : null;
  if (!meta || typeof meta !== "object" || !("target" in meta)) return false;
  const target = Array.isArray(meta.target)
    ? meta.target.join(" ")
    : meta.target;
  return typeof target === "string" &&
    target.toLowerCase().replace(/[^a-z]/g, "").includes("routeposition");
}

function revalidateSubscriberPaths(id: string) {
  revalidatePath("/dashboard/subscribers");
  revalidatePath(`/dashboard/subscribers/${id}`);
  revalidatePath(`/dashboard/subscribers/${id}/edit`);
}
