import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { Prisma } from "@/app/generated/prisma/client";
import { requirePermission } from "@/app/lib/auth/session";
import { prisma } from "@/app/lib/prisma";
import {
  createReadingAction,
  listReadingsAction,
} from "./readings";

vi.mock("@/app/lib/auth/session", () => ({
  requirePermission: vi.fn(),
}));
vi.mock("@/app/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
    reading: { count: vi.fn(), findMany: vi.fn() },
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const requirePermissionMock = vi.mocked(requirePermission);
const transactionMock = prisma.$transaction as unknown as Mock;
const subscriberId = "f1e2d3c4-b5a6-4789-8abc-def012345678";
const readingId = "a1b2c3d4-e5f6-4789-8abc-def012345678";
const actor = {
  id: "operator-1",
  name: "Reader",
  email: "reader@example.com",
  role: "READER" as const,
  sessionVersion: 0,
};
const validInput = {
  subscriberId,
  billingMonth: "2026-12",
  readingDate: "2026-12-19",
  previousReading: "125",
  currentReading: "150",
  notes: "",
};

function makeTransaction(create = vi.fn(async () => readingRecord())) {
  return {
    $queryRaw: vi.fn(async () => [{
      id: subscriberId,
      status: "ACTIVE",
      plan_type: "METERED",
    }]),
    reading: {
      findUnique: vi.fn(async () => null),
      create,
    },
  } as unknown as Prisma.TransactionClient;
}

function readingRecord() {
  return {
    id: readingId,
    subscriberId,
    billingMonth: new Date("2026-12-01T00:00:00.000Z"),
    enteredAt: new Date("2026-12-19T00:00:00.000Z"),
    previousReading: 125,
    currentReading: 150,
    consumptionKwh: 25,
    notes: null,
    status: "OK",
    syncedAt: new Date("2026-12-19T10:20:30.000Z"),
    subscriber: {
      code: "AC-100",
      name: "Subscriber Example",
      phone: null,
      routeId: "b1c2d3e4-f5a6-4789-8abc-def012345678",
      route: { name: "North" },
    },
    reader: { name: "Reader" },
  };
}

describe("reading server actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermissionMock.mockResolvedValue(actor);
  });

  it("checks read permission before reading the directory", async () => {
    requirePermissionMock.mockRejectedValue(new Error("Forbidden"));
    await expect(listReadingsAction({})).rejects.toThrow("Forbidden");
    expect(requirePermissionMock).toHaveBeenCalledWith("readings:view");
    expect(prisma.reading.count).not.toHaveBeenCalled();
  });

  it("checks create permission and rejects invalid input before opening a transaction", async () => {
    const invalid = await createReadingAction({
      ...validInput,
      currentReading: "-1",
    });
    expect(invalid).toMatchObject({
      success: false,
      error: "INVALID_INPUT",
      fieldErrors: { currentReading: expect.any(Array) },
    });
    expect(transactionMock).not.toHaveBeenCalled();

    requirePermissionMock.mockRejectedValueOnce(new Error("Forbidden"));
    await expect(createReadingAction(validInput)).rejects.toThrow("Forbidden");
    expect(requirePermissionMock).toHaveBeenLastCalledWith("readings:create");
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("creates a reading under the reader identity in a serializable transaction", async () => {
    const tx = makeTransaction();
    transactionMock.mockImplementation(
      async (
        operation: (transaction: Prisma.TransactionClient) => Promise<unknown>,
        options: unknown
      ) => {
        expect(options).toMatchObject({ isolationLevel: "Serializable" });
        return operation(tx);
      }
    );

    await expect(createReadingAction(validInput)).resolves.toMatchObject({
      success: true,
      data: { id: readingId, consumptionKwh: 25 },
    });
    expect(requirePermissionMock).toHaveBeenCalledWith("readings:create");
    expect(tx.reading.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ enteredBy: actor.id, consumptionKwh: 25 }),
    }));
  });

  it("maps adapter metadata for a duplicate subscriber billing period", async () => {
    const create = vi.fn().mockRejectedValue({
      code: "P2002",
      meta: {
        driverAdapterError: {
          cause: {
            constraint: { index: "readings_subscriber_id_billing_month_key" },
          },
        },
        modelName: "Reading",
      },
    });
    const tx = makeTransaction(create);
    transactionMock.mockImplementation(
      async (operation: (transaction: Prisma.TransactionClient) => Promise<unknown>) =>
        operation(tx)
    );

    await expect(createReadingAction(validInput)).resolves.toEqual({
      success: false,
      error: "DUPLICATE_READING",
    });
  });

  it("retries serializable conflicts and does not mask unexpected database errors", async () => {
    const tx = makeTransaction();
    transactionMock
      .mockRejectedValueOnce({ code: "P2034" })
      .mockImplementation(
        async (operation: (transaction: Prisma.TransactionClient) => Promise<unknown>) =>
          operation(tx)
      );
    await expect(createReadingAction(validInput)).resolves.toMatchObject({
      success: true,
    });
    expect(transactionMock).toHaveBeenCalledTimes(2);

    transactionMock.mockRejectedValue({ code: "P2000", message: "invalid column value" });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(createReadingAction(validInput)).resolves.toEqual({
      success: false,
      error: "DATABASE_ERROR",
    });
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
