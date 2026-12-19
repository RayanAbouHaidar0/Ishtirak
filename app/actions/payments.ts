"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@/app/generated/prisma/client";
import { requirePermission } from "@/app/lib/auth/session";
import { prisma } from "@/app/lib/prisma";
import {
  PaymentServiceError,
  findPayableBills,
  getPaymentReceipt,
  listPayments,
  recordPaymentInTransaction,
  resolvePaymentRetry,
  type PaymentRegister,
  type PaymentReceipt,
  type PayableBillOption,
  type PaymentServiceErrorCode,
} from "@/app/lib/payments/service";
import {
  paymentIdSchema,
  paymentListSchema,
  payableBillSearchSchema,
  recordPaymentSchema,
} from "@/app/lib/payments/validation";

export type PaymentActionError =
  | PaymentServiceErrorCode
  | "INVALID_INPUT"
  | "FORBIDDEN"
  | "CONCURRENT_UPDATE"
  | "DATABASE_ERROR";

export type PaymentActionResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      error: PaymentActionError;
      fieldErrors?: Record<string, string[]>;
    };

const MAX_TRANSACTION_ATTEMPTS = 3;

export async function listPaymentsAction(input: unknown): Promise<PaymentActionResult<PaymentRegister>> {
  await requirePermission("payments:create");
  const parsed = paymentListSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);
  try {
    return { success: true, data: await listPayments(prisma, parsed.data) };
  } catch (error) {
    console.error("[payments] Could not load payment register.", error);
    return { success: false, error: "DATABASE_ERROR" };
  }
}

export async function findPayableBillsAction(
  input: unknown
): Promise<PaymentActionResult<PayableBillOption[]>> {
  await requirePermission("payments:create");
  const parsed = payableBillSearchSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);
  try {
    return { success: true, data: await findPayableBills(prisma, parsed.data.search) };
  } catch (error) {
    console.error("[payments] Could not search payable bills.", error);
    return { success: false, error: "DATABASE_ERROR" };
  }
}

export async function getPaymentReceiptAction(
  input: unknown
): Promise<PaymentActionResult<PaymentReceipt>> {
  await requirePermission("receipts:issue");
  const parsed = paymentIdSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);
  try {
    const receipt = await getPaymentReceipt(prisma, parsed.data.id);
    return receipt
      ? { success: true, data: receipt }
      : { success: false, error: "NOT_FOUND" };
  } catch (error) {
    console.error("[payments] Could not load payment receipt.", error);
    return { success: false, error: "DATABASE_ERROR" };
  }
}

export async function recordPaymentAction(input: unknown): Promise<PaymentActionResult<PaymentReceipt>> {
  const staff = await requirePermission("payments:create");
  await requirePermission("receipts:issue");
  const parsed = recordPaymentSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);

  try {
    const receipt = await withPaymentMutation((tx) =>
      recordPaymentInTransaction(tx, staff.id, parsed.data)
    );
    revalidatePaymentPaths(receipt);
    return { success: true, data: receipt };
  } catch (error) {
    if (error instanceof PaymentServiceError) {
      return { success: false, error: error.code };
    }
    if (getPrismaErrorCode(error) === "P2002") {
      try {
        const replay = await resolvePaymentRetry(prisma, parsed.data);
        if (replay) {
          revalidatePaymentPaths(replay);
          return { success: true, data: replay };
        }
      } catch (replayError) {
        if (replayError instanceof PaymentServiceError) {
          return { success: false, error: replayError.code };
        }
        console.error("[payments] Could not resolve an idempotent retry.", replayError);
        return { success: false, error: "DATABASE_ERROR" };
      }
    }
    if (getPrismaErrorCode(error) === "P2034") {
      console.error("[payments] Serializable payment conflict persisted after retries.", error);
      return { success: false, error: "CONCURRENT_UPDATE" };
    }
    console.error("[payments] Payment recording failed.", error);
    return { success: false, error: "DATABASE_ERROR" };
  }
}

async function withPaymentMutation<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  for (let attempt = 1; attempt <= MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: "Serializable",
        maxWait: 10_000,
        timeout: 15_000,
      });
    } catch (error) {
      if (getPrismaErrorCode(error) !== "P2034" || attempt === MAX_TRANSACTION_ATTEMPTS) {
        throw error;
      }
    }
  }
  throw new Error("Payment transaction retry limit exceeded.");
}

function revalidatePaymentPaths(receipt: PaymentReceipt) {
  revalidatePath("/dashboard/payments");
  revalidatePath(`/dashboard/billing/${receipt.billId}`);
  revalidatePath(`/dashboard/payments/${receipt.id}`);
}

function invalidInput(
  issues: readonly { path: PropertyKey[]; message: string }[]
): PaymentActionResult<never> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) {
    const field = issue.path.length > 0 ? issue.path.join(".") : "_form";
    (fieldErrors[field] ??= []).push(issue.message);
  }
  return { success: false, error: "INVALID_INPUT", fieldErrors };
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
