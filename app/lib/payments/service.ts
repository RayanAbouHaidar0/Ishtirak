import { randomUUID } from "node:crypto";
import type { Prisma } from "@/app/generated/prisma/client";
import {
  BillingServiceError,
  getBillCollectionContext,
} from "@/app/lib/billing/service";
import type { PaymentListInput, RecordPaymentInput } from "./validation";

const PAGE_SIZE = 25;
const MAX_MONEY_CENTS = BigInt("999999999999");

type PaymentClient = Pick<Prisma.TransactionClient, "payment">;
type PaymentMutationClient = Pick<
  Prisma.TransactionClient,
  "$queryRaw" | "auditLog" | "bill" | "payment"
>;

export type PaymentListItem = {
  id: string;
  receiptNumber: string;
  billId: string;
  billNumber: string;
  accountNumber: string;
  subscriberName: string;
  billingMonth: string;
  amount: string;
  receivedAt: string;
  receivedByName: string;
};

export type PaymentRegister = {
  items: PaymentListItem[];
  totalCount: number;
  totalAmount: string;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type PayableBillOption = {
  id: string;
  billNumber: string;
  accountNumber: string;
  subscriberName: string;
  billingMonth: string;
  totalDue: string;
  amountPaid: string;
  transferredAmount: string;
  outstanding: string;
};

export type PaymentReceipt = PaymentListItem & {
  totalDue: string;
  amountPaidForBill: string;
  outstanding: string;
};

export type PaymentServiceErrorCode =
  | "NOT_FOUND"
  | "ALREADY_SETTLED"
  | "AMOUNT_EXCEEDS_BALANCE"
  | "INVALID_BALANCE_HISTORY"
  | "IDEMPOTENCY_CONFLICT";

export class PaymentServiceError extends Error {
  constructor(readonly code: PaymentServiceErrorCode) {
    super(code);
    this.name = "PaymentServiceError";
  }
}

export async function listPayments(
  client: PaymentClient,
  input: PaymentListInput
): Promise<PaymentRegister> {
  const where: Prisma.PaymentWhereInput = input.search
    ? {
        OR: [
          { receiptNumber: { contains: input.search } },
          { bill: { is: { billNumber: { contains: input.search } } } },
          { bill: { is: { accountNumberSnapshot: { contains: input.search } } } },
          { bill: { is: { subscriberNameSnapshot: { contains: input.search } } } },
        ],
      }
    : {};
  const [totalCount, aggregate] = await Promise.all([
    client.payment.count({ where }),
    client.payment.aggregate({ where, _sum: { amount: true } }),
  ]);
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const page = Math.min(input.page, totalPages);
  const payments = await client.payment.findMany({
    where,
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    orderBy: [{ receivedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      receiptNumber: true,
      amount: true,
      receivedAt: true,
      bill: {
        select: {
          id: true,
          billNumber: true,
          accountNumberSnapshot: true,
          subscriberNameSnapshot: true,
          billingMonth: true,
        },
      },
      receiver: { select: { name: true } },
    },
  });

  return {
    items: payments.map((payment) => ({
      id: payment.id,
      receiptNumber: payment.receiptNumber,
      billId: payment.bill.id,
      billNumber: payment.bill.billNumber,
      accountNumber: payment.bill.accountNumberSnapshot ?? "Legacy bill",
      subscriberName: payment.bill.subscriberNameSnapshot ?? "Historical snapshot unavailable",
      billingMonth: payment.bill.billingMonth.toISOString().slice(0, 7),
      amount: payment.amount.toString(),
      receivedAt: payment.receivedAt.toISOString(),
      receivedByName: payment.receiver.name,
    })),
    totalCount,
    totalAmount: aggregate._sum.amount?.toString() ?? "0.00",
    page,
    pageSize: PAGE_SIZE,
    totalPages,
  };
}

export async function findPayableBills(
  client: Pick<Prisma.TransactionClient, "bill">,
  search: string
): Promise<PayableBillOption[]> {
  const bills = await client.bill.findMany({
    where: {
      OR: [
        { billNumber: { contains: search } },
        { accountNumberSnapshot: { contains: search } },
        { subscriberNameSnapshot: { contains: search } },
        { subscriber: { is: { code: { contains: search } } } },
        { subscriber: { is: { name: { contains: search } } } },
      ],
    },
    orderBy: [{ billingMonth: "desc" }, { issuedAt: "desc" }],
    take: 100,
    select: {
      id: true,
      billNumber: true,
      accountNumberSnapshot: true,
      subscriberNameSnapshot: true,
      billingMonth: true,
      totalDue: true,
      payments: { select: { amount: true } },
      transfersOut: { select: { amount: true } },
      subscriber: { select: { code: true, name: true } },
    },
  });

  return bills.flatMap((bill) => {
    const context = getCollectionAmounts(
      bill.totalDue.toString(),
      bill.payments.map((payment) => payment.amount.toString()),
      bill.transfersOut.map((transfer) => transfer.amount.toString())
    );
    if (context.outstandingCents === BigInt(0)) return [];
    return [{
      id: bill.id,
      billNumber: bill.billNumber,
      accountNumber: bill.accountNumberSnapshot ?? bill.subscriber.code,
      subscriberName: bill.subscriberNameSnapshot ?? bill.subscriber.name,
      billingMonth: bill.billingMonth.toISOString().slice(0, 7),
      totalDue: toMoney(context.totalDueCents),
      amountPaid: toMoney(context.amountPaidCents),
      transferredAmount: toMoney(context.transferredCents),
      outstanding: toMoney(context.outstandingCents),
    }];
  });
}

export async function getPaymentReceipt(
  client: Pick<Prisma.TransactionClient, "payment">,
  id: string
): Promise<PaymentReceipt | null> {
  const payment = await client.payment.findUnique({
    where: { id },
    select: {
      id: true,
      receiptNumber: true,
      amount: true,
      receivedAt: true,
      bill: {
        select: {
          id: true,
          billNumber: true,
          accountNumberSnapshot: true,
          subscriberNameSnapshot: true,
          billingMonth: true,
          totalDue: true,
          payments: { select: { amount: true } },
          transfersOut: { select: { amount: true } },
        },
      },
      receiver: { select: { name: true } },
    },
  });
  if (!payment) return null;
  const collection = getCollectionAmounts(
    payment.bill.totalDue.toString(),
    payment.bill.payments.map((record) => record.amount.toString()),
    payment.bill.transfersOut.map((transfer) => transfer.amount.toString())
  );
  return {
    id: payment.id,
    receiptNumber: payment.receiptNumber,
    billId: payment.bill.id,
    billNumber: payment.bill.billNumber,
    accountNumber: payment.bill.accountNumberSnapshot ?? "Legacy bill",
    subscriberName: payment.bill.subscriberNameSnapshot ?? "Historical snapshot unavailable",
    billingMonth: payment.bill.billingMonth.toISOString().slice(0, 7),
    amount: payment.amount.toString(),
    receivedAt: payment.receivedAt.toISOString(),
    receivedByName: payment.receiver.name,
    totalDue: toMoney(collection.totalDueCents),
    amountPaidForBill: toMoney(collection.amountPaidCents),
    outstanding: toMoney(collection.outstandingCents),
  };
}

export async function recordPaymentInTransaction(
  tx: PaymentMutationClient,
  actorId: string,
  input: RecordPaymentInput
): Promise<PaymentReceipt> {
  const amountCents = toCents(input.amount);
  const prior = await findIdempotentPayment(tx, input.clientUuid);
  if (prior) return requireMatchingReplay(tx, prior, input);

  const billReference = await tx.bill.findUnique({
    where: { id: input.billId },
    select: { subscriberId: true },
  });
  if (!billReference) throw new PaymentServiceError("NOT_FOUND");

  await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM subscribers WHERE id = ${billReference.subscriberId} FOR UPDATE
  `;
  const lockedBills = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM bills WHERE id = ${input.billId} FOR UPDATE
  `;
  if (lockedBills.length === 0) throw new PaymentServiceError("NOT_FOUND");

  const existingAfterLock = await findIdempotentPayment(tx, input.clientUuid);
  if (existingAfterLock) return requireMatchingReplay(tx, existingAfterLock, input);

  let context: Awaited<ReturnType<typeof getBillCollectionContext>>;
  try {
    context = await getBillCollectionContext(tx, input.billId);
  } catch (error) {
    if (error instanceof BillingServiceError && error.code === "PAYMENT_EXCEEDS_BALANCE") {
      throw new PaymentServiceError("INVALID_BALANCE_HISTORY");
    }
    throw error;
  }
  if (!context) throw new PaymentServiceError("NOT_FOUND");
  const totalDueCents = toCents(context.totalDue);
  const paidCents = toCents(context.amountPaid);
  const outstandingCents = toCents(context.outstanding);
  if (outstandingCents < BigInt(0) || paidCents > totalDueCents) {
    throw new PaymentServiceError("INVALID_BALANCE_HISTORY");
  }
  if (outstandingCents === BigInt(0)) throw new PaymentServiceError("ALREADY_SETTLED");
  if (amountCents > outstandingCents) throw new PaymentServiceError("AMOUNT_EXCEEDS_BALANCE");

  const payment = await tx.payment.create({
    data: {
      clientUuid: input.clientUuid,
      billId: input.billId,
      amount: input.amount,
      receiptNumber: `RCP-${randomUUID().toUpperCase()}`,
      receivedBy: actorId,
    },
    select: { id: true, receiptNumber: true },
  });
  const newPaidCents = paidCents + amountCents;
  await tx.bill.update({
    where: { id: input.billId },
    data: {
      amountPaid: toMoney(newPaidCents),
      status: newPaidCents === totalDueCents ? "PAID" : "PARTIALLY_PAID",
    },
  });
  await tx.auditLog.create({
    data: {
      actorId,
      action: "payment.record",
      entity: "Payment",
      entityId: payment.id,
      details: {
        billId: input.billId,
        receiptNumber: payment.receiptNumber,
        amount: input.amount,
      },
    },
  });

  const receipt = await getPaymentReceipt(tx, payment.id);
  if (!receipt) throw new PaymentServiceError("NOT_FOUND");
  return receipt;
}

export async function resolvePaymentRetry(
  client: PaymentClient,
  input: RecordPaymentInput
): Promise<PaymentReceipt | null> {
  const prior = await findIdempotentPayment(client, input.clientUuid);
  if (!prior) return null;
  return requireMatchingReplay(client, prior, input);
}

async function findIdempotentPayment(
  tx: PaymentClient,
  clientUuid: string
) {
  return tx.payment.findUnique({
    where: { clientUuid },
    select: { id: true, billId: true, amount: true },
  });
}

async function requireMatchingReplay(
  tx: PaymentClient,
  prior: { id: string; billId: string; amount: { toString(): string } },
  input: RecordPaymentInput
) {
  if (prior.billId !== input.billId || toCents(prior.amount.toString()) !== toCents(input.amount)) {
    throw new PaymentServiceError("IDEMPOTENCY_CONFLICT");
  }
  const receipt = await getPaymentReceipt(tx, prior.id);
  if (!receipt) throw new PaymentServiceError("NOT_FOUND");
  return receipt;
}

function getCollectionAmounts(total: string, payments: string[], transfers: string[]) {
  const totalDueCents = toCents(total);
  const amountPaidCents = payments.reduce((sum, amount) => sum + toCents(amount), BigInt(0));
  const transferredCents = transfers.reduce((sum, amount) => sum + toCents(amount), BigInt(0));
  const outstandingCents = totalDueCents - amountPaidCents - transferredCents;
  if (outstandingCents < BigInt(0)) throw new PaymentServiceError("INVALID_BALANCE_HISTORY");
  return { totalDueCents, amountPaidCents, transferredCents, outstandingCents };
}

function toCents(value: string): bigint {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(100) + BigInt((fraction + "00").slice(0, 2));
}

function toMoney(cents: bigint): string {
  if (cents < BigInt(0) || cents > MAX_MONEY_CENTS) {
    throw new PaymentServiceError("INVALID_BALANCE_HISTORY");
  }
  const units = cents / BigInt(100);
  const remainder = cents % BigInt(100);
  return `${units}.${remainder.toString().padStart(2, "0")}`;
}
