import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@/app/generated/prisma/client";
import {
  findPayableBills,
  recordPaymentInTransaction,
} from "./service";

const billId = "f1e2d3c4-b5a6-4789-8abc-def012345678";
const subscriberId = "a1b2c3d4-e5f6-4789-8abc-def012345678";
const paymentId = "b1c2d3e4-f5a6-4789-8abc-def012345678";
const actorId = "c1d2e3f4-a5b6-4789-8abc-def012345678";
const clientUuid = "d1e2f3a4-b5c6-4789-8abc-def012345678";

function decimal(value: string) {
  return { toString: () => value };
}

function createTransaction(options: {
  paid?: string[];
  transferred?: string[];
  duplicate?: { id: string; billId: string; amount: string } | null;
} = {}) {
  const created: { id: string; receiptNumber: string; amount: string }[] = [];
  const payment = {
    findUnique: vi.fn(async (args: { where: { clientUuid?: string; id?: string } }) => {
      if (args.where.clientUuid) {
        const duplicate = options.duplicate;
        return duplicate
          ? { ...duplicate, amount: decimal(duplicate.amount) }
          : null;
      }
      if (args.where.id === paymentId && created.length > 0) {
        const record = created[0];
        return {
          id: record.id,
          receiptNumber: record.receiptNumber,
          amount: decimal(record.amount),
          receivedAt: new Date("2026-12-19T10:00:00.000Z"),
          bill: {
            id: billId,
            billNumber: "BILL-202612-001",
            accountNumberSnapshot: "AC-100",
            subscriberNameSnapshot: "Subscriber",
            billingMonth: new Date("2026-12-01T00:00:00.000Z"),
            totalDue: decimal("100.00"),
            payments: [...(options.paid ?? []).map((amount) => ({ amount: decimal(amount) })), { amount: decimal(record.amount) }],
            transfersOut: (options.transferred ?? []).map((amount) => ({ amount: decimal(amount) })),
          },
          receiver: { name: "Collector" },
        };
      }
      return null;
    }),
    create: vi.fn(async (args: { data: { receiptNumber: string; amount: string } }) => {
      const record = { id: paymentId, receiptNumber: args.data.receiptNumber, amount: args.data.amount };
      created.push(record);
      return { id: record.id, receiptNumber: record.receiptNumber };
    }),
  };
  const bill = {
    findUnique: vi.fn(async (args: { select?: { subscriberId?: boolean } }) => {
      if (args.select?.subscriberId) return { subscriberId };
      return {
        id: billId,
        totalDue: decimal("100.00"),
        payments: (options.paid ?? []).map((amount) => ({ amount: decimal(amount) })),
        transfersOut: (options.transferred ?? []).map((amount) => ({ amount: decimal(amount) })),
      };
    }),
    update: vi.fn(async () => ({})),
  };
  const tx = {
    $queryRaw: vi.fn(async () => [{ id: billId }]),
    bill,
    payment,
    auditLog: { create: vi.fn(async () => ({})) },
  } as unknown as Prisma.TransactionClient;
  return { tx, bill, payment, created };
}

describe("payment service", () => {
  it("records a partial payment against the outstanding amount after transfers", async () => {
    const { tx, bill, payment, created } = createTransaction({
      paid: ["25.00"],
      transferred: ["10.00"],
    });

    const receipt = await recordPaymentInTransaction(tx, actorId, {
      clientUuid,
      billId,
      amount: "20.00",
    });

    expect(receipt).toMatchObject({
      billNumber: "BILL-202612-001",
      amount: "20.00",
      amountPaidForBill: "45.00",
      outstanding: "45.00",
    });
    expect(created).toHaveLength(1);
    expect(payment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ clientUuid, billId, amount: "20.00", receivedBy: actorId }),
      select: { id: true, receiptNumber: true },
    });
    expect(bill.update).toHaveBeenCalledWith({
      where: { id: billId },
      data: { amountPaid: "45.00", status: "PARTIALLY_PAID" },
    });
  });

  it("rejects a payment larger than the current outstanding balance", async () => {
    const { tx, payment } = createTransaction({
      paid: ["25.00"],
      transferred: ["10.00"],
    });

    await expect(recordPaymentInTransaction(tx, actorId, {
      clientUuid,
      billId,
      amount: "65.01",
    })).rejects.toMatchObject({
      code: "AMOUNT_EXCEEDS_BALANCE",
    });
    expect(payment.create).not.toHaveBeenCalled();
  });

  it("marks the bill paid when recorded payments reach its total due", async () => {
    const { tx, bill } = createTransaction({ paid: ["25.00"] });

    await recordPaymentInTransaction(tx, actorId, {
      clientUuid,
      billId,
      amount: "75.00",
    });

    expect(bill.update).toHaveBeenCalledWith({
      where: { id: billId },
      data: { amountPaid: "100.00", status: "PAID" },
    });
  });

  it("returns an existing payment for a matching idempotent retry", async () => {
    const { tx, bill, payment } = createTransaction({
      duplicate: { id: paymentId, billId, amount: "20.00" },
    });
    payment.findUnique.mockImplementation(async (args: { where: { clientUuid?: string; id?: string } }) => {
      if (args.where.clientUuid) {
        return { id: paymentId, billId, amount: decimal("20.00") };
      }
      return {
        id: paymentId,
        receiptNumber: "RCP-EXISTING",
        amount: decimal("20.00"),
        receivedAt: new Date("2026-12-19T10:00:00.000Z"),
        bill: {
          id: billId,
          billNumber: "BILL-202612-001",
          accountNumberSnapshot: "AC-100",
          subscriberNameSnapshot: "Subscriber",
          billingMonth: new Date("2026-12-01T00:00:00.000Z"),
          totalDue: decimal("100.00"),
          payments: [{ amount: decimal("20.00") }],
          transfersOut: [],
        },
        receiver: { name: "Collector" },
      };
    });

    const receipt = await recordPaymentInTransaction(tx, actorId, {
      clientUuid,
      billId,
      amount: "20.00",
    });

    expect(receipt.receiptNumber).toBe("RCP-EXISTING");
    expect(bill.findUnique).not.toHaveBeenCalled();
  });

  it("calculates bill availability from payment and transfer records", async () => {
    const client = {
      bill: {
        findMany: vi.fn(async () => [{
          id: billId,
          billNumber: "BILL-202612-001",
          accountNumberSnapshot: "AC-100",
          subscriberNameSnapshot: "Subscriber",
          billingMonth: new Date("2026-12-01T00:00:00.000Z"),
          totalDue: decimal("100.00"),
          payments: [{ amount: decimal("50.00") }],
          transfersOut: [{ amount: decimal("25.00") }],
          subscriber: { code: "AC-100", name: "Subscriber" },
        }]),
      },
    } as unknown as Prisma.TransactionClient;

    await expect(findPayableBills(client, "AC-100")).resolves.toMatchObject([{
      id: billId,
      outstanding: "25.00",
      amountPaid: "50.00",
      transferredAmount: "25.00",
    }]);
  });
});
