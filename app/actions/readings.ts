"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@/app/generated/prisma/client";
import { requirePermission } from "@/app/lib/auth/session";
import { prisma } from "@/app/lib/prisma";
import {
  createReadingInTransaction,
  listReadings,
  ReadingServiceError,
  type ReadingDetail,
  type ReadingPage,
} from "@/app/lib/readings/service";
import { createReadingSchema, readingListSchema } from "@/app/lib/readings/validation";

export type ReadingActionError =
  | "INVALID_INPUT"
  | "SUBSCRIBER_NOT_FOUND"
  | "SUBSCRIBER_NOT_ELIGIBLE"
  | "DUPLICATE_READING"
  | "NOT_FOUND"
  | "CONCURRENT_CHANGE"
  | "DATABASE_ERROR";

export type ReadingActionResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      error: ReadingActionError;
      fieldErrors?: Record<string, string[]>;
    };

const MAX_TRANSACTION_ATTEMPTS = 3;

export async function listReadingsAction(
  input: unknown
): Promise<ReadingActionResult<ReadingPage>> {
  await requirePermission("readings:view");
  const parsed = readingListSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    return { success: true, data: await listReadings(prisma, parsed.data) };
  } catch (error) {
    console.error("[readings] Could not list readings.", error);
    return { success: false, error: "DATABASE_ERROR" };
  }
}

export async function createReadingAction(
  input: unknown
): Promise<ReadingActionResult<ReadingDetail>> {
  const staff = await requirePermission("readings:create");
  const parsed = createReadingSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    const reading = await withReadingMutation((tx) =>
      createReadingInTransaction(tx, staff.id, parsed.data)
    );
    revalidatePath("/dashboard/readings");
    revalidatePath(`/dashboard/readings/${reading.id}`);
    return { success: true, data: reading };
  } catch (error) {
    return mutationFailure(error);
  }
}

async function withReadingMutation<T>(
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
  throw new Error("Reading transaction retry limit exceeded.");
}

function invalidInput(
  issues: readonly { path: PropertyKey[]; message: string }[]
): ReadingActionResult<never> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) {
    const field = issue.path.length > 0 ? issue.path.join(".") : "_form";
    (fieldErrors[field] ??= []).push(issue.message);
  }
  return { success: false, error: "INVALID_INPUT", fieldErrors };
}

function mutationFailure(error: unknown): ReadingActionResult<never> {
  if (error instanceof ReadingServiceError) {
    return { success: false, error: error.code };
  }
  switch (getPrismaErrorCode(error)) {
    case "P2002":
      if (isDuplicateBillingPeriod(error)) {
        return { success: false, error: "DUPLICATE_READING" };
      }
      console.error("[readings] Unexpected unique constraint conflict.", error);
      return { success: false, error: "DATABASE_ERROR" };
    case "P2003":
      return { success: false, error: "SUBSCRIBER_NOT_FOUND" };
    case "P2034":
      console.error("[readings] Serializable transaction conflict persisted after retries.", error);
      return { success: false, error: "CONCURRENT_CHANGE" };
    default:
      console.error("[readings] Reading mutation failed.", error);
      return { success: false, error: "DATABASE_ERROR" };
  }
}

function isDuplicateBillingPeriod(error: unknown) {
  const meta = asRecord(asRecord(error)?.meta);
  if (!meta) return false;
  if (isBillingPeriodConstraint(meta.target)) return true;

  const adapterError = asRecord(meta.driverAdapterError);
  const cause = asRecord(adapterError?.cause);
  const constraint = asRecord(cause?.constraint);
  return isBillingPeriodConstraint(constraint?.index);
}

function isBillingPeriodConstraint(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(isBillingPeriodConstraint);
  if (typeof value !== "string") return false;

  const normalized = value.toLowerCase().replace(/[^a-z]/g, "");
  return normalized === "subscriberidbillingmonth" ||
    normalized === "readingssubscriberidbillingmonthkey";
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
