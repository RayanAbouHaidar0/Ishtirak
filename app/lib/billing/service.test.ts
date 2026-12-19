import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@/app/generated/prisma/client";
import {
  getBill,
  getBillCollectionContext,
  generateBillsInTransaction,
  listBills,
  previewBills,
} from "./service";

const subscriberId = "f1e2d3c4-b5a6-4789-8abc-def012345678";
const secondSubscriberId = "a1b2c3d4-e5f6-4789-8abc-def012345678";
const readingId = "b1c2d3e4-f5a6-4789-8abc-def012345678";
const priorBillId = "c1d2e3f4-a5b6-4789-8abc-def012345678";
const actorId = "d1e2f3a4-b5c6-4789-8abc-def012345678";
const billingMonth = "2026-12";
const monthDate = new Date("2026-12-01T00:00:00.000Z");
const route = { id: "route-1", name: "North" };

type BillFindManyArgs = { where?: { billingMonth?: { gte?: Date; lt?: Date } } };

function decimal(value: string) {
  return { toString: () => value };
}

function meteredSubscriber() {
  return {
    id: subscriberId,
    code: "AC-100",
    name: "Metered Customer",
    phone: "961-70-123456",
    planType: "METERED",
    amperage: null,
    route,
  };
}

function reading(overrides: Record<string, unknown> = {}) {
  return {
    id: readingId,
    subscriberId,
    previousReading: 100,
    currentReading: 110,
    status: "OK",
    ...overrides,
  };
}

function makeClient(options: {
  tariff?: { id: string; billingMonth: Date; kwhRate: { toString(): string }; status: string } | null;
  subscribers?: Array<Record<string, unknown>>;
  readings?: Array<Record<string, unknown>>;
  history?: Array<Record<string, unknown>>;
  currentBills?: Array<{ subscriberId: string; billingMonth: Date }>;
  previousBills?: Array<Record<string, unknown>>;
  listedBills?: Array<Record<string, unknown>>;
  paymentTotals?: Array<{ billId: string; _sum: { amount: { toString(): string } | null } }>;
  transferTotals?: Array<{ sourceBillId: string; _sum: { amount: { toString(): string } | null } }>;
  createBillsError?: Error;
} = {}) {
  const billFindMany = vi.fn(async (args: BillFindManyArgs) => {
    if (args.where?.billingMonth?.gte) return options.currentBills ?? [];
    if (args.where?.billingMonth?.lt) return options.previousBills ?? [];
    return options.listedBills ?? [];
  });
  const client = {
    $queryRaw: vi.fn(async () => []),
    tariff: {
      findUnique: vi.fn(async () => options.tariff === undefined
        ? { id: "tariff-2026-12", billingMonth: monthDate, kwhRate: decimal("1.2500"), status: "LOCKED" }
        : options.tariff),
    },
    subscriber: {
      findMany: vi.fn(async () => options.subscribers ?? [meteredSubscriber()]),
    },
    reading: {
      findMany: vi.fn(async () => options.readings ?? [reading()]),
    },
    subscriptionHistory: {
      findMany: vi.fn(async () => options.history ?? []),
    },
    bill: {
      findMany: billFindMany,
      findUnique: vi.fn(async () => null),
      createMany: vi.fn(async () => {
        if (options.createBillsError) throw options.createBillsError;
        return { count: 1 };
      }),
    },
    billBalanceTransfer: {
      createMany: vi.fn(async () => ({ count: 0 })),
      groupBy: vi.fn(async () => options.transferTotals ?? []),
    },
    payment: {
      groupBy: vi.fn(async () => options.paymentTotals ?? []),
    },
    route: {
      findMany: vi.fn(async () => [route]),
    },
    auditLog: {
      createMany: vi.fn(async () => ({ count: 1 })),
    },
  } as unknown as Prisma.TransactionClient;
  return { client, billFindMany };
}

describe("billing service", () => {
  beforeEach(() => vi.clearAllMocks());

  it("calculates metered consumption and rounds the energy amount to cents", async () => {
    const { client } = makeClient({
      tariff: { id: "tariff-2026-12", billingMonth: monthDate, kwhRate: decimal("1.2550"), status: "LOCKED" },
      readings: [reading({ currentReading: 103 })],
    });

    const preview = await previewBills(client, billingMonth);

    expect(preview.lines).toMatchObject([{
      planType: "METERED",
      previousReading: 100,
      currentReading: 103,
      consumptionKwh: 3,
      energyAmount: "3.77",
      fixedMonthlyPrice: "0.00",
      totalDue: "3.77",
    }]);
  });

  it("uses the fixed subscription snapshot effective on the first of the month", async () => {
    const { client } = makeClient({
      subscribers: [{
        id: subscriberId,
        code: "AC-100",
        name: "Fixed Customer",
        planType: "FIXED_AMPERE",
        amperage: 10,
        route,
      }],
      history: [{
        id: "history-1",
        effectiveAt: new Date("2026-12-01T00:00:00.000Z"),
        recordedAt: new Date("2026-12-01T10:00:00.000Z"),
        status: "ACTIVE",
        amperage: 15,
        monthlyPrice: decimal("42.50"),
        tariffAmpPriceId: "amp-price-1",
        subscription: { subscriberId },
        ampPrice: { tariffId: "tariff-2026-11" },
      }],
    });

    const preview = await previewBills(client, billingMonth);

    expect(preview.lines).toMatchObject([{
      planType: "FIXED_AMPERE",
      consumptionKwh: null,
      energyAmount: "0.00",
      amperage: 15,
      fixedMonthlyPrice: "42.50",
      totalDue: "42.50",
    }]);
  });

  it("carries prior unpaid amounts and transfers the source balance exactly once", async () => {
    const { client } = makeClient({
      readings: [reading({ currentReading: 100 })],
      previousBills: [{
        id: priorBillId,
        subscriberId,
        totalDue: decimal("50.00"),
        payments: [{ amount: decimal("10.00") }],
        transfersOut: [{ amount: decimal("5.00") }],
      }],
    });

    const preview = await previewBills(client, billingMonth);

    expect(preview.lines[0]).toMatchObject({
      energyAmount: "0.00",
      previousBalance: "35.00",
      totalDue: "35.00",
    });

    const generated = await generateBillsInTransaction(client, actorId, billingMonth);
    const transfers = vi.mocked(client.billBalanceTransfer.createMany);
    expect(generated.transferredAmount).toBe("35.00");
    expect(transfers).toHaveBeenCalledWith({
      data: [expect.objectContaining({ sourceBillId: priorBillId, amount: "35.00", createdBy: actorId })],
    });
  });

  it("handles zero consumption without charging fixed fees", async () => {
    const { client } = makeClient({
      readings: [reading({ currentReading: 100 })],
    });

    const preview = await previewBills(client, billingMonth);

    expect(preview.lines[0]).toMatchObject({
      consumptionKwh: 0,
      energyAmount: "0.00",
      fixedMonthlyPrice: "0.00",
      totalDue: "0.00",
    });
  });

  it("blocks generation when a metered subscriber has no applicable reading", async () => {
    const { client } = makeClient({ readings: [] });

    const preview = await previewBills(client, billingMonth);

    expect(preview.canGenerate).toBe(false);
    expect(preview.issues).toMatchObject([{ code: "MISSING_READING", subscriberId }]);
    await expect(generateBillsInTransaction(client, actorId, billingMonth))
      .rejects.toMatchObject({ code: "MISSING_BILLING_DATA" });
  });

  it("blocks flagged readings rather than billing unverified consumption", async () => {
    const { client } = makeClient({ readings: [reading({ status: "FLAGGED" })] });

    await expect(previewBills(client, billingMonth)).resolves.toMatchObject({
      canGenerate: false,
      issues: [{ code: "READING_NOT_BILLABLE" }],
    });
  });

  it("requires a locked tariff for the selected billing month", async () => {
    const { client } = makeClient({ tariff: null });

    await expect(previewBills(client, billingMonth))
      .rejects.toMatchObject({ code: "NO_LOCKED_TARIFF" });
  });

  it("blocks fixed amperage billing when no subscription history exists", async () => {
    const { client } = makeClient({
      subscribers: [{
        id: subscriberId,
        code: "AC-100",
        name: "Fixed Customer",
        planType: "FIXED_AMPERE",
        amperage: 10,
        route,
      }],
      history: [],
    });

    await expect(previewBills(client, billingMonth)).resolves.toMatchObject({
      canGenerate: false,
      issues: [{ code: "MISSING_SUBSCRIPTION" }],
    });
  });

  it("blocks fixed amperage billing when the historical tariff price is missing", async () => {
    const { client } = makeClient({
      subscribers: [{
        id: subscriberId,
        code: "AC-100",
        name: "Fixed Customer",
        planType: "FIXED_AMPERE",
        amperage: 10,
        route,
      }],
      history: [{
        id: "history-1",
        effectiveAt: new Date("2026-12-01T00:00:00.000Z"),
        recordedAt: new Date("2026-12-01T10:00:00.000Z"),
        status: "ACTIVE",
        amperage: 10,
        monthlyPrice: decimal("25.00"),
        tariffAmpPriceId: null,
        subscription: { subscriberId },
        ampPrice: null,
      }],
    });

    await expect(previewBills(client, billingMonth)).resolves.toMatchObject({
      canGenerate: false,
      issues: [{ code: "MISSING_SUBSCRIPTION" }],
    });
  });

  it("does not create duplicate monthly bills", async () => {
    const { client } = makeClient({
      currentBills: [{ subscriberId, billingMonth: monthDate }],
    });

    await expect(generateBillsInTransaction(client, actorId, billingMonth))
      .rejects.toMatchObject({ code: "ALREADY_GENERATED" });
    expect(vi.mocked(client.bill.createMany)).not.toHaveBeenCalled();
  });

  it("prevents out-of-order billing when a later bill already exists", async () => {
    const { client } = makeClient({
      currentBills: [{ subscriberId, billingMonth: new Date("2027-01-01T00:00:00.000Z") }],
    });

    await expect(previewBills(client, billingMonth)).resolves.toMatchObject({
      canGenerate: false,
      issues: [{ code: "NON_CHRONOLOGICAL_BILLING" }],
    });
  });

  it("stores the metered reading and pricing snapshots in the generated bill", async () => {
    const { client } = makeClient({
      readings: [reading({ currentReading: 100 })],
    });

    await generateBillsInTransaction(client, actorId, billingMonth);

    expect(vi.mocked(client.bill.createMany)).toHaveBeenCalledWith({
      data: [expect.objectContaining({
        accountNumberSnapshot: "AC-100",
        subscriberNameSnapshot: "Metered Customer",
        phoneSnapshot: "961-70-123456",
        routeIdSnapshot: route.id,
        routeNameSnapshot: route.name,
        planTypeSnapshot: "METERED",
        previousReadingSnapshot: 100,
        currentReadingSnapshot: 100,
        consumptionKwh: 0,
        kwhRateSnapshot: "1.2500",
        energyAmount: "0.00",
        fixedMonthlyPriceSnapshot: "0.00",
        totalDue: "0.00",
        issuedBy: actorId,
      })],
    });
  });

  it("rolls back the batch when bill insertion fails before transfers or audit", async () => {
    const { client } = makeClient({
      readings: [reading({ currentReading: 100 })],
      createBillsError: new Error("insert failed"),
    });

    await expect(generateBillsInTransaction(client, actorId, billingMonth))
      .rejects.toThrow("insert failed");
    expect(vi.mocked(client.billBalanceTransfer.createMany)).not.toHaveBeenCalled();
    expect(vi.mocked(client.auditLog.createMany)).not.toHaveBeenCalled();
  });

  it("derives payment status and aggregate balances from recorded payments and transfers", async () => {
    const { client } = makeClient({
      listedBills: [
        {
          id: priorBillId,
          billNumber: "BILL-OLD",
          subscriberId,
          accountNumberSnapshot: "AC-100",
          subscriberNameSnapshot: "Customer",
          planTypeSnapshot: "METERED",
          billingMonth: new Date("2026-10-01T00:00:00.000Z"),
          energyAmount: decimal("50.00"),
          fixedMonthlyPriceSnapshot: decimal("0.00"),
          previousBalance: decimal("0.00"),
          totalDue: decimal("50.00"),
          issuedAt: new Date("2026-10-01T00:00:00.000Z"),
          subscriber: { code: "AC-100", name: "Customer", route },
          payments: [{ amount: decimal("10.00") }],
          transfersOut: [{ amount: decimal("40.00") }],
        },
        {
          id: secondSubscriberId,
          billNumber: "BILL-NEW",
          subscriberId: secondSubscriberId,
          accountNumberSnapshot: "AC-200",
          subscriberNameSnapshot: "Customer Two",
          planTypeSnapshot: "METERED",
          billingMonth: monthDate,
          energyAmount: decimal("30.00"),
          fixedMonthlyPriceSnapshot: decimal("0.00"),
          previousBalance: decimal("40.00"),
          totalDue: decimal("70.00"),
          issuedAt: new Date("2026-12-01T00:00:00.000Z"),
          subscriber: { code: "AC-200", name: "Customer Two", route },
          payments: [{ amount: decimal("70.00") }],
          transfersOut: [],
        },
      ],
      paymentTotals: [
        { billId: priorBillId, _sum: { amount: decimal("10.00") } },
        { billId: secondSubscriberId, _sum: { amount: decimal("70.00") } },
      ],
      transferTotals: [
        { sourceBillId: priorBillId, _sum: { amount: decimal("40.00") } },
      ],
    });

    const page = await listBills(client, {
      search: "",
      routeId: null,
      billingMonth: null,
      status: "ALL",
      page: 1,
    });

    expect(page.items.map((bill) => bill.status)).toEqual(["PARTIALLY_PAID", "PAID"]);
    expect(page.summary).toMatchObject({
      billedAmount: "80.00",
      collectedAmount: "80.00",
      outstandingBalance: "0.00",
      paidBills: 1,
      partiallyPaidBills: 1,
      transferredBills: 1,
    });
  });

  it("filters by payment status after calculating actual payment state", async () => {
    const { client } = makeClient({
      listedBills: [{
        id: priorBillId,
        billNumber: "BILL-1",
        subscriberId,
        accountNumberSnapshot: "AC-100",
        subscriberNameSnapshot: "Customer",
        planTypeSnapshot: "METERED",
        billingMonth: monthDate,
        energyAmount: decimal("20.00"),
        fixedMonthlyPriceSnapshot: decimal("0.00"),
        previousBalance: decimal("0.00"),
        totalDue: decimal("20.00"),
        issuedAt: new Date("2026-12-01T00:00:00.000Z"),
        subscriber: { code: "AC-100", name: "Customer", route },
        payments: [{ amount: decimal("5.00") }],
        transfersOut: [],
      }],
      paymentTotals: [{ billId: priorBillId, _sum: { amount: decimal("5.00") } }],
    });

    const page = await listBills(client, {
      search: "",
      routeId: null,
      billingMonth: null,
      status: "PARTIALLY_PAID",
      page: 1,
    });

    expect(page.items).toHaveLength(1);
    expect(page.items[0].status).toBe("PARTIALLY_PAID");
  });

  it("exposes the non-collectible balance after an invoice is superseded", async () => {
    const { client } = makeClient();
    vi.mocked(client.bill.findUnique).mockResolvedValue({
      id: priorBillId,
      totalDue: decimal("50.00"),
      payments: [{ amount: decimal("10.00") }],
      transfersOut: [{ amount: decimal("40.00") }],
    } as never);

    await expect(getBillCollectionContext(client, priorBillId)).resolves.toEqual({
      billId: priorBillId,
      totalDue: "50.00",
      amountPaid: "10.00",
      transferredAmount: "40.00",
      outstanding: "0.00",
      isSuperseded: true,
    });
  });

  it("displays saved subscriber and financial snapshots instead of current subscriber data", async () => {
    const { client } = makeClient();
    vi.mocked(client.bill.findUnique).mockResolvedValue({
      id: priorBillId,
      billNumber: "BILL-SNAPSHOT",
      subscriberId,
      accountNumberSnapshot: "OLD-ACCOUNT",
      subscriberNameSnapshot: "Historical Name",
      phoneSnapshot: "961-70-111111",
      routeNameSnapshot: "Historical Route",
      planTypeSnapshot: "METERED",
      billingMonth: monthDate,
      tariffId: "tariff-2026-12",
      tariffAmpPriceId: null,
      previousReadingSnapshot: 100,
      currentReadingSnapshot: 110,
      consumptionKwh: 10,
      kwhRateSnapshot: decimal("1.2500"),
      energyAmount: decimal("12.50"),
      amperageSnapshot: null,
      fixedMonthlyPriceSnapshot: decimal("0.00"),
      previousBalance: decimal("0.00"),
      totalDue: decimal("12.50"),
      issuedAt: new Date("2026-12-01T00:00:00.000Z"),
      subscriber: { code: "NEW-ACCOUNT", name: "Current Name", phone: null, route },
      tariff: { billingMonth: monthDate },
      payments: [],
      transfersIn: [],
      transfersOut: [],
    } as never);

    const bill = await getBill(client, priorBillId);

    expect(bill).toMatchObject({
      accountNumber: "OLD-ACCOUNT",
      subscriberName: "Historical Name",
      phone: "961-70-111111",
      routeName: "Historical Route",
      previousReading: 100,
      currentReading: 110,
      consumptionKwh: 10,
      kwhRate: "1.2500",
      energyAmount: "12.50",
    });
  });

  it("does not substitute mutable subscriber details when a legacy bill lacks snapshots", async () => {
    const { client } = makeClient();
    vi.mocked(client.bill.findUnique).mockResolvedValue({
      id: priorBillId,
      billNumber: "BILL-LEGACY",
      subscriberId,
      accountNumberSnapshot: null,
      subscriberNameSnapshot: null,
      phoneSnapshot: null,
      routeNameSnapshot: null,
      planTypeSnapshot: null,
      billingMonth: monthDate,
      tariffId: "tariff-2026-12",
      tariffAmpPriceId: null,
      previousReadingSnapshot: null,
      currentReadingSnapshot: null,
      consumptionKwh: null,
      kwhRateSnapshot: null,
      energyAmount: decimal("12.50"),
      amperageSnapshot: null,
      fixedMonthlyPriceSnapshot: null,
      previousBalance: decimal("0.00"),
      totalDue: decimal("12.50"),
      issuedAt: new Date("2026-12-01T00:00:00.000Z"),
      subscriber: { code: "CURRENT-ACCOUNT", name: "Current Name", phone: "961-70-999999", route },
      tariff: { billingMonth: monthDate },
      payments: [],
      transfersIn: [],
      transfersOut: [],
    } as never);

    await expect(getBill(client, priorBillId)).resolves.toMatchObject({
      accountNumber: "-",
      subscriberName: "Historical snapshot unavailable",
      routeName: "-",
      phone: null,
    });
  });
});
