import { randomUUID } from "node:crypto";
import type { Prisma } from "@/app/generated/prisma/client";
import type { BillingListInput } from "./validation";

const PAGE_SIZE = 25;
const BIGINT_ZERO = BigInt(0);
const BIGINT_ONE = BigInt(1);
const CENTS_PER_UNIT = BigInt(100);
const RATE_SCALE = BigInt(10_000);
const MAX_MONEY_CENTS = BigInt("999999999999");

type BillingClient = Pick<
  Prisma.TransactionClient,
  "bill" | "billBalanceTransfer" | "payment" | "reading" | "route" | "subscriber" | "subscriptionHistory" | "tariff"
>;

export type BillPaymentStatus = "UNPAID" | "PARTIALLY_PAID" | "PAID";
export type BillPlanType = "METERED" | "FIXED_AMPERE";

export type BillingIssueCode =
  | "MISSING_READING"
  | "READING_NOT_BILLABLE"
  | "MISSING_SUBSCRIPTION"
  | "NON_CHRONOLOGICAL_BILLING";

export type BillingIssue = {
  subscriberId: string;
  accountNumber: string;
  subscriberName: string;
  code: BillingIssueCode;
};

export type BillPreviewLine = {
  subscriberId: string;
  accountNumber: string;
  subscriberName: string;
  phone: string | null;
  routeId: string;
  routeName: string;
  planType: BillPlanType;
  previousReading: number | null;
  currentReading: number | null;
  consumptionKwh: number | null;
  kwhRate: string;
  energyAmount: string;
  amperage: number | null;
  fixedMonthlyPrice: string;
  previousBalance: string;
  totalDue: string;
};

export type BillPreview = {
  billingMonth: string;
  tariffMonth: string;
  lines: BillPreviewLine[];
  issues: BillingIssue[];
  existingBillCount: number;
  totals: {
    billCount: number;
    energyAmount: string;
    fixedMonthlyPrice: string;
    previousBalance: string;
    totalDue: string;
  };
  canGenerate: boolean;
};

export type BillListItem = {
  id: string;
  billNumber: string;
  subscriberId: string;
  accountNumber: string;
  subscriberName: string;
  routeName: string;
  planType: BillPlanType | null;
  billingMonth: string;
  energyAmount: string;
  fixedMonthlyPrice: string;
  previousBalance: string;
  totalDue: string;
  amountPaid: string;
  outstanding: string;
  status: BillPaymentStatus;
  isSuperseded: boolean;
  issuedAt: string;
};

export type BillingSummary = {
  billCount: number;
  billedAmount: string;
  collectedAmount: string;
  outstandingBalance: string;
  paidBills: number;
  unpaidBills: number;
  partiallyPaidBills: number;
  transferredBills: number;
};

export type BillPage = {
  items: BillListItem[];
  summary: BillingSummary;
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type BillTransferView = {
  id: string;
  billNumber: string;
  billingMonth: string;
  amount: string;
  createdAt: string;
};

export type BillPaymentView = {
  id: string;
  receiptNumber: string;
  amount: string;
  receivedAt: string;
  receivedByName: string;
};

export type BillDetail = BillListItem & {
  phone: string | null;
  previousReading: number | null;
  currentReading: number | null;
  consumptionKwh: number | null;
  kwhRate: string | null;
  amperage: number | null;
  tariffMonth: string;
  tariffAmpPriceId: string | null;
  payments: BillPaymentView[];
  transfersIn: BillTransferView[];
  transfersOut: BillTransferView[];
};

export type BillCollectionContext = {
  billId: string;
  totalDue: string;
  amountPaid: string;
  transferredAmount: string;
  outstanding: string;
  isSuperseded: boolean;
};

export type BillRouteOption = { id: string; name: string };

export type BillingServiceErrorCode =
  | "NO_LOCKED_TARIFF"
  | "MISSING_BILLING_DATA"
  | "ALREADY_GENERATED"
  | "NON_CHRONOLOGICAL_BILLING"
  | "PAYMENT_EXCEEDS_BALANCE"
  | "INVALID_BALANCE_HISTORY"
  | "AMOUNT_OVERFLOW"
  | "NOT_FOUND";

export class BillingServiceError extends Error {
  constructor(
    readonly code: BillingServiceErrorCode,
    readonly issues: BillingIssue[] = []
  ) {
    super(code);
  }
}

type TransferSource = { billId: string; amountCents: bigint };
type PreparedBill = {
  line: BillPreviewLine;
  planType: BillPlanType;
  readingId: string | null;
  tariffAmpPriceId: string | null;
  kwhRate: string;
  transferSources: TransferSource[];
};

export async function getBillingRoutes(
  client: Pick<Prisma.TransactionClient, "route">
): Promise<BillRouteOption[]> {
  return client.route.findMany({
    select: { id: true, name: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}

export async function previewBills(
  client: BillingClient,
  billingMonth: string
): Promise<BillPreview> {
  const plan = await buildBillingPlan(client, billingMonth);
  return plan.preview;
}

export async function generateBillsInTransaction(
  tx: Prisma.TransactionClient,
  actorId: string,
  billingMonth: string
): Promise<{ billingMonth: string; generatedCount: number; transferredAmount: string }> {
  const monthDate = parseBillingMonth(billingMonth);
  await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM tariffs
    WHERE billing_month = ${monthDate} AND status = 'LOCKED'
    FOR UPDATE
  `;
  await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM subscribers
    WHERE status = 'ACTIVE'
    ORDER BY id
    FOR UPDATE
  `;

  const plan = await buildBillingPlan(tx, billingMonth);
  if (plan.preview.existingBillCount > 0) {
    throw new BillingServiceError("ALREADY_GENERATED");
  }
  if (plan.preview.issues.length > 0) {
    throw new BillingServiceError("MISSING_BILLING_DATA", plan.preview.issues);
  }

  const billRows = plan.prepared.map((prepared) => {
    const id = randomUUID();
    const billNumber = `BILL-${billingMonth.replace("-", "")}-${id.replace(/-/g, "").slice(0, 20).toUpperCase()}`;
    const dueCents = decimalToCents(prepared.line.totalDue);
    return {
      id,
      billNumber,
      prepared,
      data: {
        id,
        billNumber,
        subscriberId: prepared.line.subscriberId,
        accountNumberSnapshot: prepared.line.accountNumber,
        subscriberNameSnapshot: prepared.line.subscriberName,
        phoneSnapshot: prepared.line.phone,
        routeIdSnapshot: prepared.line.routeId,
        routeNameSnapshot: prepared.line.routeName,
        planTypeSnapshot: prepared.planType,
        billingMonth: monthDate,
        tariffId: plan.tariff.id,
        tariffAmpPriceId: prepared.tariffAmpPriceId,
        readingId: prepared.readingId,
        previousReadingSnapshot: prepared.line.previousReading,
        currentReadingSnapshot: prepared.line.currentReading,
        consumptionKwh: prepared.line.consumptionKwh,
        kwhRateSnapshot: prepared.kwhRate,
        energyAmount: prepared.line.energyAmount,
        amperageSnapshot: prepared.line.amperage,
        fixedMonthlyPriceSnapshot: prepared.line.fixedMonthlyPrice,
        fixedFee: "0.00",
        previousBalance: prepared.line.previousBalance,
        totalDue: prepared.line.totalDue,
        amountPaid: "0.00",
        status: "UNPAID" as const,
        shareToken: randomUUID(),
        issuedBy: actorId,
      },
      dueCents,
    };
  });

  if (billRows.length > 0) {
    await tx.bill.createMany({ data: billRows.map((row) => row.data) });

    const transferRows = billRows.flatMap((row) =>
      row.prepared.transferSources.map((source) => ({
        id: randomUUID(),
        sourceBillId: source.billId,
        targetBillId: row.id,
        amount: centsToDecimal(source.amountCents),
        createdBy: actorId,
      }))
    );
    if (transferRows.length > 0) {
      await tx.billBalanceTransfer.createMany({ data: transferRows });
    }

    await tx.auditLog.createMany({
      data: billRows.map((row) => ({
        actorId,
        action: "bill.generate",
        entity: "Bill",
        entityId: row.id,
        details: {
          billNumber: row.billNumber,
          billingMonth,
          subscriberId: row.prepared.line.subscriberId,
          energyAmount: row.prepared.line.energyAmount,
          fixedMonthlyPrice: row.prepared.line.fixedMonthlyPrice,
          previousBalance: row.prepared.line.previousBalance,
          totalDue: row.prepared.line.totalDue,
        },
      })),
    });
  }

  const totalTransferred = billRows.reduce(
    (total, row) =>
      total + row.prepared.transferSources.reduce(
        (sum, source) => sum + source.amountCents,
        BIGINT_ZERO
      ),
    BIGINT_ZERO
  );
  return {
    billingMonth,
    generatedCount: billRows.length,
    transferredAmount: centsToDecimal(totalTransferred),
  };
}

export async function listBills(
  client: BillingClient,
  filters: BillingListInput
): Promise<BillPage> {
  const where = buildBillWhere(filters);
  const [bills, paymentTotals, transferTotals] = await Promise.all([
    client.bill.findMany({
      where,
      select: {
        id: true,
        billNumber: true,
        subscriberId: true,
        accountNumberSnapshot: true,
        subscriberNameSnapshot: true,
        routeNameSnapshot: true,
        routeIdSnapshot: true,
        planTypeSnapshot: true,
        billingMonth: true,
        energyAmount: true,
        fixedMonthlyPriceSnapshot: true,
        previousBalance: true,
        totalDue: true,
        issuedAt: true,
      },
      orderBy: [{ billingMonth: "desc" }, { issuedAt: "desc" }, { id: "desc" }],
    }),
    client.payment.groupBy({
      by: ["billId"],
      where: { bill: { is: where } },
      _sum: { amount: true },
    }),
    client.billBalanceTransfer.groupBy({
      by: ["sourceBillId"],
      where: { source: { is: where } },
      _sum: { amount: true },
    }),
  ]);
  const paymentsByBill = new Map(
    paymentTotals.map((payment) => [payment.billId, payment._sum.amount ?? "0.00"])
  );
  const transfersByBill = new Map(
    transferTotals.map((transfer) => [transfer.sourceBillId, transfer._sum.amount ?? "0.00"])
  );
  const mapped = bills.map((bill) =>
    mapBillListItem(
      bill,
      decimalToCents(paymentsByBill.get(bill.id) ?? "0.00"),
      decimalToCents(transfersByBill.get(bill.id) ?? "0.00")
    )
  );
  const summary = summarizeBills(mapped);
  const filtered = filters.status === "ALL"
    ? mapped
    : mapped.filter((bill) => bill.status === filters.status);
  const totalCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const page = Math.min(filters.page, totalPages);
  const items = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return {
    items,
    summary,
    totalCount,
    page,
    pageSize: PAGE_SIZE,
    totalPages,
  };
}

export async function getBill(
  client: Pick<Prisma.TransactionClient, "bill">,
  id: string
): Promise<BillDetail | null> {
  const bill = await client.bill.findUnique({
    where: { id },
    select: {
      id: true,
      billNumber: true,
      subscriberId: true,
      accountNumberSnapshot: true,
      subscriberNameSnapshot: true,
      phoneSnapshot: true,
      routeNameSnapshot: true,
      planTypeSnapshot: true,
      billingMonth: true,
      tariffId: true,
      tariffAmpPriceId: true,
      previousReadingSnapshot: true,
      currentReadingSnapshot: true,
      consumptionKwh: true,
      kwhRateSnapshot: true,
      energyAmount: true,
      amperageSnapshot: true,
      fixedMonthlyPriceSnapshot: true,
      previousBalance: true,
      totalDue: true,
      issuedAt: true,
      tariff: { select: { billingMonth: true } },
      payments: {
        select: {
          id: true,
          receiptNumber: true,
          amount: true,
          receivedAt: true,
          receiver: { select: { name: true } },
        },
        orderBy: [{ receivedAt: "desc" }, { id: "desc" }],
      },
      transfersIn: {
        select: {
          id: true,
          amount: true,
          createdAt: true,
          source: { select: { billNumber: true, billingMonth: true } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      },
      transfersOut: {
        select: {
          id: true,
          amount: true,
          createdAt: true,
          target: { select: { billNumber: true, billingMonth: true } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      },
    },
  });
  if (!bill) return null;

  const amountPaidCents = sumCents(bill.payments.map((payment) => payment.amount));
  const transferredOutCents = sumCents(bill.transfersOut.map((transfer) => transfer.amount));
  const totalDueCents = decimalToCents(bill.totalDue);
  const outstandingCents = remainingCents(totalDueCents, amountPaidCents, transferredOutCents);
  const status = paymentStatus(totalDueCents, amountPaidCents);

  return {
    id: bill.id,
    billNumber: bill.billNumber,
    subscriberId: bill.subscriberId,
    accountNumber: bill.accountNumberSnapshot ?? "-",
    subscriberName: bill.subscriberNameSnapshot ?? "Historical snapshot unavailable",
    routeName: bill.routeNameSnapshot ?? "-",
    phone: bill.phoneSnapshot,
    planType: bill.planTypeSnapshot,
    billingMonth: toDateString(bill.billingMonth),
    previousReading: bill.previousReadingSnapshot,
    currentReading: bill.currentReadingSnapshot,
    consumptionKwh: bill.consumptionKwh,
    kwhRate: bill.kwhRateSnapshot?.toString() ?? null,
    energyAmount: bill.energyAmount.toString(),
    amperage: bill.amperageSnapshot,
    fixedMonthlyPrice: bill.fixedMonthlyPriceSnapshot?.toString() ?? "0.00",
    previousBalance: bill.previousBalance.toString(),
    totalDue: bill.totalDue.toString(),
    amountPaid: centsToDecimal(amountPaidCents),
    outstanding: centsToDecimal(outstandingCents),
    status,
    isSuperseded: transferredOutCents > BIGINT_ZERO && outstandingCents === BIGINT_ZERO,
    issuedAt: bill.issuedAt.toISOString(),
    tariffMonth: toDateString(bill.tariff.billingMonth).slice(0, 7),
    tariffAmpPriceId: bill.tariffAmpPriceId,
    payments: bill.payments.map((payment) => ({
      id: payment.id,
      receiptNumber: payment.receiptNumber,
      amount: payment.amount.toString(),
      receivedAt: payment.receivedAt.toISOString(),
      receivedByName: payment.receiver.name,
    })),
    transfersIn: bill.transfersIn.map((transfer) => ({
      id: transfer.id,
      billNumber: transfer.source.billNumber,
      billingMonth: toDateString(transfer.source.billingMonth).slice(0, 7),
      amount: transfer.amount.toString(),
      createdAt: transfer.createdAt.toISOString(),
    })),
    transfersOut: bill.transfersOut.map((transfer) => ({
      id: transfer.id,
      billNumber: transfer.target.billNumber,
      billingMonth: toDateString(transfer.target.billingMonth).slice(0, 7),
      amount: transfer.amount.toString(),
      createdAt: transfer.createdAt.toISOString(),
    })),
  };
}

export async function getBillCollectionContext(
  client: Pick<Prisma.TransactionClient, "bill">,
  id: string
): Promise<BillCollectionContext | null> {
  const bill = await client.bill.findUnique({
    where: { id },
    select: {
      id: true,
      totalDue: true,
      payments: { select: { amount: true } },
      transfersOut: { select: { amount: true } },
    },
  });
  if (!bill) return null;

  const totalDueCents = decimalToCents(bill.totalDue);
  const amountPaidCents = sumCents(bill.payments.map((payment) => payment.amount));
  const transferredCents = sumCents(bill.transfersOut.map((transfer) => transfer.amount));
  const outstandingCents = remainingCents(totalDueCents, amountPaidCents, transferredCents);
  return {
    billId: bill.id,
    totalDue: centsToDecimal(totalDueCents),
    amountPaid: centsToDecimal(amountPaidCents),
    transferredAmount: centsToDecimal(transferredCents),
    outstanding: centsToDecimal(outstandingCents),
    isSuperseded: transferredCents > BIGINT_ZERO && outstandingCents === BIGINT_ZERO,
  };
}

export function getBillWhere(filters: BillingListInput): Prisma.BillWhereInput {
  return buildBillWhere(filters);
}

function buildBillWhere(filters: BillingListInput): Prisma.BillWhereInput {
  const billingMonth = filters.billingMonth
    ? parseBillingMonth(filters.billingMonth)
    : null;
  const and: Prisma.BillWhereInput[] = [];
  if (filters.routeId) {
    and.push({
      OR: [
        { routeIdSnapshot: filters.routeId },
        {
          routeIdSnapshot: null,
          subscriber: { is: { routeId: filters.routeId } },
        },
      ],
    });
  }
  if (filters.search) {
    and.push({
      OR: [
        { accountNumberSnapshot: { contains: filters.search } },
        { subscriberNameSnapshot: { contains: filters.search } },
        { subscriber: { is: { code: { contains: filters.search } } } },
        { subscriber: { is: { name: { contains: filters.search } } } },
      ],
    });
  }
  return {
    ...(billingMonth ? { billingMonth } : {}),
    ...(and.length > 0 ? { AND: and } : {}),
  };
}

async function buildBillingPlan(client: BillingClient, billingMonth: string) {
  const monthDate = parseBillingMonth(billingMonth);
  const endDate = endOfMonth(monthDate);
  const [tariff, subscribers, billsForMonthOrLater] = await Promise.all([
    client.tariff.findUnique({
      where: { billingMonth: monthDate },
      select: { id: true, billingMonth: true, kwhRate: true, status: true },
    }),
    client.subscriber.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        code: true,
        name: true,
        phone: true,
        planType: true,
        amperage: true,
        route: { select: { id: true, name: true } },
      },
      orderBy: [{ code: "asc" }],
    }),
    client.bill.findMany({
      where: { billingMonth: { gte: monthDate } },
      select: { subscriberId: true, billingMonth: true },
    }),
  ]);
  if (!tariff || tariff.status !== "LOCKED") {
    throw new BillingServiceError("NO_LOCKED_TARIFF");
  }

  const meteredIds = subscribers
    .filter((subscriber) => subscriber.planType === "METERED")
    .map((subscriber) => subscriber.id);
  const fixedIds = subscribers
    .filter((subscriber) => subscriber.planType === "FIXED_AMPERE")
    .map((subscriber) => subscriber.id);
  const [readings, subscriptionHistory, previousBills] = await Promise.all([
    meteredIds.length > 0
      ? client.reading.findMany({
          where: {
            subscriberId: { in: meteredIds },
            billingMonth: monthDate,
          },
          select: {
            id: true,
            subscriberId: true,
            previousReading: true,
            currentReading: true,
            status: true,
          },
        })
      : Promise.resolve([]),
    fixedIds.length > 0
      ? client.subscriptionHistory.findMany({
          where: {
            effectiveAt: { lte: endDate },
            subscription: { is: { subscriberId: { in: fixedIds } } },
          },
          select: {
            id: true,
            effectiveAt: true,
            recordedAt: true,
            status: true,
            amperage: true,
            monthlyPrice: true,
            tariffAmpPriceId: true,
            subscription: { select: { subscriberId: true } },
            ampPrice: { select: { tariffId: true } },
          },
          orderBy: [{ effectiveAt: "desc" }, { recordedAt: "desc" }, { id: "desc" }],
        })
      : Promise.resolve([]),
    subscribers.length > 0
      ? client.bill.findMany({
          where: {
            subscriberId: { in: subscribers.map((subscriber) => subscriber.id) },
            billingMonth: { lt: monthDate },
          },
          select: {
            id: true,
            subscriberId: true,
            totalDue: true,
            payments: { select: { amount: true } },
            transfersOut: { select: { amount: true } },
          },
          orderBy: [{ billingMonth: "asc" }, { issuedAt: "asc" }],
        })
      : Promise.resolve([]),
  ]);

  const readingsBySubscriber = new Map(readings.map((reading) => [reading.subscriberId, reading]));
  const historyBySubscriber = new Map<string, typeof subscriptionHistory>();
  for (const history of subscriptionHistory) {
    const rows = historyBySubscriber.get(history.subscription.subscriberId) ?? [];
    rows.push(history);
    historyBySubscriber.set(history.subscription.subscriberId, rows);
  }
  const billsBySubscriber = new Map<string, Array<{ billId: string; amountCents: bigint }>>();
  for (const bill of previousBills) {
    const paid = sumCents(bill.payments.map((payment) => payment.amount));
    const transferred = sumCents(bill.transfersOut.map((transfer) => transfer.amount));
    const outstanding = decimalToCents(bill.totalDue) - paid - transferred;
    if (outstanding < BIGINT_ZERO) {
      throw new BillingServiceError("PAYMENT_EXCEEDS_BALANCE");
    }
    if (outstanding === BIGINT_ZERO) continue;
    const rows = billsBySubscriber.get(bill.subscriberId) ?? [];
    rows.push({ billId: bill.id, amountCents: outstanding });
    billsBySubscriber.set(bill.subscriberId, rows);
  }

  const existingBillCount = billsForMonthOrLater.filter(
    (bill) => bill.billingMonth.getTime() === monthDate.getTime()
  ).length;
  const futureBillSubscribers = new Set(
    billsForMonthOrLater
      .filter((bill) => bill.billingMonth.getTime() > monthDate.getTime())
      .map((bill) => bill.subscriberId)
  );
  const issues: BillingIssue[] = [];
  const prepared: PreparedBill[] = [];

  for (const subscriber of subscribers) {
    const transferSources = billsBySubscriber.get(subscriber.id) ?? [];
    const previousBalanceCents = transferSources.reduce(
      (total, source) => total + source.amountCents,
      BIGINT_ZERO
    );
    assertMoneyRange(previousBalanceCents);
    const previousBalance = centsToDecimal(previousBalanceCents);
    const baseLine = {
      subscriberId: subscriber.id,
      accountNumber: subscriber.code,
      subscriberName: subscriber.name,
      phone: subscriber.phone,
      routeId: subscriber.route.id,
      routeName: subscriber.route.name,
      planType: subscriber.planType,
      previousBalance,
    };

    if (subscriber.planType === "METERED") {
      const reading = readingsBySubscriber.get(subscriber.id);
      if (!reading) {
        issues.push({ ...baseLine, code: "MISSING_READING" });
        continue;
      }
      if (reading.status !== "OK" && reading.status !== "APPROVED") {
        issues.push({ ...baseLine, code: "READING_NOT_BILLABLE" });
        continue;
      }
      if (futureBillSubscribers.has(subscriber.id)) {
        issues.push({ ...baseLine, code: "NON_CHRONOLOGICAL_BILLING" });
        continue;
      }

      const consumptionKwh = reading.currentReading - reading.previousReading;
      if (reading.previousReading < 0 || reading.currentReading < reading.previousReading) {
        issues.push({ ...baseLine, code: "READING_NOT_BILLABLE" });
        continue;
      }
      const energyAmount = centsToDecimal(
        energyAmountCents(consumptionKwh, tariff.kwhRate.toString())
      );
      const totalDueCents = decimalToCents(energyAmount) + previousBalanceCents;
      assertMoneyRange(decimalToCents(energyAmount));
      assertMoneyRange(totalDueCents);
      const line: BillPreviewLine = {
        ...baseLine,
        planType: "METERED",
        previousReading: reading.previousReading,
        currentReading: reading.currentReading,
        consumptionKwh,
        kwhRate: tariff.kwhRate.toString(),
        energyAmount,
        amperage: null,
        fixedMonthlyPrice: "0.00",
        totalDue: centsToDecimal(totalDueCents),
      };
      prepared.push({
        line,
        planType: "METERED",
        readingId: reading.id,
        tariffAmpPriceId: null,
        kwhRate: tariff.kwhRate.toString(),
        transferSources,
      });
      continue;
    }

    const historyRows = historyBySubscriber.get(subscriber.id) ?? [];
    if (historyRows.length === 0) {
      issues.push({ ...baseLine, code: "MISSING_SUBSCRIPTION" });
      continue;
    }
    const historyAtMonthStart = historyRows.find(
      (history) => history.effectiveAt.getTime() <= monthDate.getTime()
    );
    if (!historyAtMonthStart || historyAtMonthStart.status !== "ACTIVE") continue;
    if (futureBillSubscribers.has(subscriber.id)) {
      issues.push({ ...baseLine, code: "NON_CHRONOLOGICAL_BILLING" });
      continue;
    }
    if (!historyAtMonthStart.tariffAmpPriceId || !historyAtMonthStart.ampPrice?.tariffId) {
      issues.push({ ...baseLine, code: "MISSING_SUBSCRIPTION" });
      continue;
    }

    const fixedMonthlyPrice = historyAtMonthStart.monthlyPrice.toString();
    const fixedPriceCents = decimalToCents(fixedMonthlyPrice);
    const totalDueCents = fixedPriceCents + previousBalanceCents;
    assertMoneyRange(fixedPriceCents);
    assertMoneyRange(totalDueCents);
    const line: BillPreviewLine = {
      ...baseLine,
      planType: "FIXED_AMPERE",
      previousReading: null,
      currentReading: null,
      consumptionKwh: null,
      kwhRate: tariff.kwhRate.toString(),
      energyAmount: "0.00",
      amperage: historyAtMonthStart.amperage,
      fixedMonthlyPrice,
      totalDue: centsToDecimal(totalDueCents),
    };
    prepared.push({
      line,
      planType: "FIXED_AMPERE",
      readingId: null,
      tariffAmpPriceId: historyAtMonthStart.tariffAmpPriceId,
      kwhRate: tariff.kwhRate.toString(),
      transferSources,
    });
  }

  const totals = prepared.reduce(
    (current, row) => ({
      energy: current.energy + decimalToCents(row.line.energyAmount),
      fixed: current.fixed + decimalToCents(row.line.fixedMonthlyPrice),
      previous: current.previous + decimalToCents(row.line.previousBalance),
      due: current.due + decimalToCents(row.line.totalDue),
    }),
    {
      energy: BIGINT_ZERO,
      fixed: BIGINT_ZERO,
      previous: BIGINT_ZERO,
      due: BIGINT_ZERO,
    }
  );

  return {
    tariff,
    prepared,
    preview: {
      billingMonth,
      tariffMonth: toDateString(tariff.billingMonth).slice(0, 7),
      lines: prepared.map((row) => row.line),
      issues,
      existingBillCount,
      totals: {
        billCount: prepared.length,
        energyAmount: centsToDecimal(totals.energy),
        fixedMonthlyPrice: centsToDecimal(totals.fixed),
        previousBalance: centsToDecimal(totals.previous),
        totalDue: centsToDecimal(totals.due),
      },
      canGenerate: existingBillCount === 0 && issues.length === 0,
    },
  };
}

function mapBillListItem(bill: {
  id: string;
  billNumber: string;
  subscriberId: string;
  accountNumberSnapshot: string | null;
  subscriberNameSnapshot: string | null;
  routeNameSnapshot: string | null;
  planTypeSnapshot: BillPlanType | null;
  billingMonth: Date;
  energyAmount: { toString(): string };
  fixedMonthlyPriceSnapshot: { toString(): string } | null;
  previousBalance: { toString(): string };
  totalDue: { toString(): string };
  issuedAt: Date;
}, amountPaid: bigint, transfersOut: bigint): BillListItem {
  return {
    id: bill.id,
    billNumber: bill.billNumber,
    subscriberId: bill.subscriberId,
    accountNumber: bill.accountNumberSnapshot ?? "-",
    subscriberName: bill.subscriberNameSnapshot ?? "Historical snapshot unavailable",
    routeName: bill.routeNameSnapshot ?? "-",
    planType: bill.planTypeSnapshot,
    billingMonth: toDateString(bill.billingMonth).slice(0, 7),
    energyAmount: bill.energyAmount.toString(),
    fixedMonthlyPrice: bill.fixedMonthlyPriceSnapshot?.toString() ?? "0.00",
    previousBalance: bill.previousBalance.toString(),
    totalDue: bill.totalDue.toString(),
    amountPaid: centsToDecimal(amountPaid),
    outstanding: centsToDecimal(
      remainingCents(decimalToCents(bill.totalDue), amountPaid, transfersOut)
    ),
    status: paymentStatus(decimalToCents(bill.totalDue), amountPaid),
    isSuperseded: transfersOut > BIGINT_ZERO &&
      remainingCents(decimalToCents(bill.totalDue), amountPaid, transfersOut) === BIGINT_ZERO,
    issuedAt: bill.issuedAt.toISOString(),
  };
}

function summarizeBills(bills: BillListItem[]): BillingSummary {
  return bills.reduce<BillingSummary>(
    (summary, bill) => {
      summary.billCount += 1;
      summary.billedAmount = centsToDecimal(
        decimalToCents(summary.billedAmount) +
          decimalToCents(bill.energyAmount) +
          decimalToCents(bill.fixedMonthlyPrice)
      );
      summary.collectedAmount = centsToDecimal(
        decimalToCents(summary.collectedAmount) + decimalToCents(bill.amountPaid)
      );
      summary.outstandingBalance = centsToDecimal(
        decimalToCents(summary.outstandingBalance) + decimalToCents(bill.outstanding)
      );
      if (bill.status === "PAID") summary.paidBills += 1;
      else if (bill.status === "PARTIALLY_PAID") summary.partiallyPaidBills += 1;
      else summary.unpaidBills += 1;
      if (bill.isSuperseded) summary.transferredBills += 1;
      return summary;
    },
    {
      billCount: 0,
      billedAmount: "0.00",
      collectedAmount: "0.00",
      outstandingBalance: "0.00",
      paidBills: 0,
      unpaidBills: 0,
      partiallyPaidBills: 0,
      transferredBills: 0,
    }
  );
}

function paymentStatus(totalDueCents: bigint, amountPaidCents: bigint): BillPaymentStatus {
  if (amountPaidCents > BIGINT_ZERO && amountPaidCents >= totalDueCents) return "PAID";
  if (amountPaidCents > BIGINT_ZERO) return "PARTIALLY_PAID";
  return "UNPAID";
}

function remainingCents(totalDue: bigint, paid: bigint, transferred: bigint): bigint {
  const remaining = totalDue - paid - transferred;
  if (remaining < BIGINT_ZERO) {
    throw new BillingServiceError("INVALID_BALANCE_HISTORY");
  }
  return remaining;
}

function assertMoneyRange(cents: bigint) {
  if (cents < BIGINT_ZERO || cents > MAX_MONEY_CENTS) {
    throw new BillingServiceError("AMOUNT_OVERFLOW");
  }
}

function energyAmountCents(consumptionKwh: number, kwhRate: string): bigint {
  const rateTenThousandths = decimalToTenThousandths(kwhRate);
  const product = BigInt(consumptionKwh) * rateTenThousandths;
  return (product + BigInt(50)) / CENTS_PER_UNIT;
}

function decimalToTenThousandths(value: string): bigint {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * RATE_SCALE + BigInt((fraction + "0000").slice(0, 4));
}

function decimalToCents(value: string | { toString(): string }): bigint {
  const [whole, fraction = ""] = value.toString().split(".");
  const sign = whole.startsWith("-") ? -BIGINT_ONE : BIGINT_ONE;
  const absoluteWhole = whole.startsWith("-") ? whole.slice(1) : whole;
  return sign * (
    BigInt(absoluteWhole) * CENTS_PER_UNIT +
    BigInt((fraction + "00").slice(0, 2))
  );
}

function centsToDecimal(cents: bigint): string {
  const sign = cents < BIGINT_ZERO ? "-" : "";
  const absolute = cents < BIGINT_ZERO ? -cents : cents;
  return `${sign}${absolute / CENTS_PER_UNIT}.${(absolute % CENTS_PER_UNIT).toString().padStart(2, "0")}`;
}

function sumCents(values: Array<string | { toString(): string }>): bigint {
  return values.reduce<bigint>(
    (sum, value) => sum + decimalToCents(value),
    BIGINT_ZERO
  );
}

function parseBillingMonth(value: string): Date {
  const date = new Date(`${value}-01T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 7) !== value) {
    throw new Error("Invalid billing month reached billing service.");
  }
  return date;
}

function endOfMonth(firstDay: Date): Date {
  return new Date(Date.UTC(firstDay.getUTCFullYear(), firstDay.getUTCMonth() + 1, 0));
}

function toDateString(value: Date): string {
  return value.toISOString().slice(0, 10);
}
