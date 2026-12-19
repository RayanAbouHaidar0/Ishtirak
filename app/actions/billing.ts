"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@/app/generated/prisma/client";
import { requirePermission } from "@/app/lib/auth/session";
import { prisma } from "@/app/lib/prisma";
import {
  BillingServiceError,
  generateBillsInTransaction,
  getBill,
  getBillingRoutes,
  listBills,
  previewBills,
  type BillDetail,
  type BillPage,
  type BillPreview,
  type BillingIssue,
  type BillRouteOption,
  type BillingServiceErrorCode,
} from "@/app/lib/billing/service";
import {
  billIdSchema,
  billingListSchema,
  generateBillsSchema,
} from "@/app/lib/billing/validation";

export type BillingActionError =
  | "INVALID_INPUT"
  | BillingServiceErrorCode
  | "CONCURRENT_GENERATION"
  | "DATABASE_ERROR";

export type BillingActionResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      error: BillingActionError;
      fieldErrors?: Record<string, string[]>;
      issues?: BillingIssue[];
    };

const MAX_TRANSACTION_ATTEMPTS = 3;

export async function listBillsAction(input: unknown): Promise<BillingActionResult<BillPage>> {
  await requirePermission("bills:manage");
  const parsed = billingListSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    return { success: true, data: await listBills(prisma, parsed.data) };
  } catch (error) {
    console.error("[billing] Could not list bills.", error);
    return { success: false, error: "DATABASE_ERROR" };
  }
}

export async function getBillAction(input: unknown): Promise<BillingActionResult<BillDetail>> {
  await requirePermission("bills:manage");
  const parsed = billIdSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    const bill = await getBill(prisma, parsed.data.id);
    return bill
      ? { success: true, data: bill }
      : { success: false, error: "NOT_FOUND" };
  } catch (error) {
    console.error("[billing] Could not load bill details.", error);
    return { success: false, error: "DATABASE_ERROR" };
  }
}

export async function getBillingRoutesAction(): Promise<BillingActionResult<BillRouteOption[]>> {
  await requirePermission("bills:manage");
  try {
    return { success: true, data: await getBillingRoutes(prisma) };
  } catch (error) {
    console.error("[billing] Could not load route filters.", error);
    return { success: false, error: "DATABASE_ERROR" };
  }
}

export async function previewBillsAction(input: unknown): Promise<BillingActionResult<BillPreview>> {
  await requirePermission("bills:manage");
  const parsed = generateBillsSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    return { success: true, data: await previewBills(prisma, parsed.data.billingMonth) };
  } catch (error) {
    return mutationFailure(error);
  }
}

export async function generateBillsAction(
  input: unknown
): Promise<BillingActionResult<{ billingMonth: string; generatedCount: number; transferredAmount: string }>> {
  const staff = await requirePermission("bills:manage");
  const parsed = generateBillsSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    const result = await withBillingMutation((tx) =>
      generateBillsInTransaction(tx, staff.id, parsed.data.billingMonth)
    );
    revalidatePath("/dashboard/billing");
    return { success: true, data: result };
  } catch (error) {
    return mutationFailure(error);
  }
}

async function withBillingMutation<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  for (let attempt = 1; attempt <= MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: "Serializable",
        maxWait: 10_000,
        timeout: 60_000,
      });
    } catch (error) {
      if (getPrismaErrorCode(error) !== "P2034") throw error;
      if (attempt === MAX_TRANSACTION_ATTEMPTS) throw error;
    }
  }
  throw new Error("Billing transaction retry limit exceeded.");
}

function invalidInput(
  issues: readonly { path: PropertyKey[]; message: string }[]
): BillingActionResult<never> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) {
    const field = issue.path.length > 0 ? issue.path.join(".") : "_form";
    (fieldErrors[field] ??= []).push(issue.message);
  }
  return { success: false, error: "INVALID_INPUT", fieldErrors };
}

function mutationFailure(error: unknown): BillingActionResult<never> {
  if (error instanceof BillingServiceError) {
    return {
      success: false,
      error: error.code,
      ...(error.issues.length > 0 ? { issues: error.issues } : {}),
    };
  }

  switch (getPrismaErrorCode(error)) {
    case "P2002":
      if (isBillPeriodConstraint(error)) {
        return { success: false, error: "ALREADY_GENERATED" };
      }
      console.error("[billing] Unexpected unique constraint conflict.", error);
      return { success: false, error: "DATABASE_ERROR" };
    case "P2034":
      console.error("[billing] Serializable generation conflict persisted after retries.", error);
      return { success: false, error: "CONCURRENT_GENERATION" };
    default:
      console.error("[billing] Bill generation failed.", error);
      return { success: false, error: "DATABASE_ERROR" };
  }
}

function isBillPeriodConstraint(error: unknown): boolean {
  const meta = asRecord(asRecord(error)?.meta);
  if (!meta) return false;
  if (isBillPeriodTarget(meta.target)) return true;
  const adapter = asRecord(meta.driverAdapterError);
  const cause = asRecord(adapter?.cause);
  const constraint = asRecord(cause?.constraint);
  return isBillPeriodTarget(constraint?.index);
}

function isBillPeriodTarget(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(isBillPeriodTarget);
  if (typeof value !== "string") return false;
  const normalized = value.toLowerCase().replace(/[^a-z]/g, "");
  return normalized === "subscriberidbillingmonth" ||
    normalized === "billssubscriberidbillingmonthkey";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null
    ? value as Record<string, unknown>
    : null;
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
