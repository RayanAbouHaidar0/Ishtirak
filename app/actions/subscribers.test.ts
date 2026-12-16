import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { Prisma } from "@/app/generated/prisma/client";
import { requirePermission } from "@/app/lib/auth/session";
import { prisma } from "@/app/lib/prisma";
import {
  createSubscriberAction,
  listSubscribersAction,
  updateSubscriberAction,
} from "./subscribers";

vi.mock("@/app/lib/auth/session", () => ({
  requirePermission: vi.fn(),
}));
vi.mock("@/app/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
    subscriber: {
      count: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

const requirePermissionMock = vi.mocked(requirePermission);
const transactionMock = prisma.$transaction as unknown as Mock;
const subscriberDelegate = prisma.subscriber as unknown as {
  count: Mock;
  findMany: Mock;
};
const routeId = "f1e2d3c4-b5a6-4789-8abc-def012345678";
const operator = {
  id: "operator-1",
  name: "Operator",
  email: "operator@example.com",
  role: "OPERATOR" as const,
  sessionVersion: 0,
};
const validInput = {
  accountNumber: "AC-200",
  name: "New Subscriber",
  phone: "+961 70 123 456",
  address: "New Street",
  notes: null,
  routeId,
  planType: "METERED",
  amperage: null,
};
const subscriberId = "b1e2d3c4-f5a6-4789-8abc-def012345678";
const updatedAt = "2026-01-02T03:04:05.000Z";

function makeTransaction(create: Mock) {
  const record = {
    id: subscriberId,
    code: validInput.accountNumber,
    name: validInput.name,
    phone: validInput.phone,
    address: validInput.address,
    notes: null,
    routeId,
    routePosition: 1,
    planType: "METERED",
    amperage: null,
    status: "ACTIVE",
    createdAt: new Date(updatedAt),
    updatedAt: new Date(updatedAt),
    route: { id: routeId, name: "North", active: true },
  };
  return {
    $queryRaw: vi.fn(async () => [{ id: routeId }]),
    auditLog: { create: vi.fn(async () => ({})) },
    subscriber: {
      aggregate: vi.fn(async () => ({ _max: { routePosition: null } })),
      create,
      findUnique: vi.fn(async () => record),
      update: vi.fn(async () => record),
    },
  } as unknown as Prisma.TransactionClient;
}

describe("subscriber server actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermissionMock.mockResolvedValue(operator);
  });

  it("requires subscriber management permission before writing", async () => {
    requirePermissionMock.mockRejectedValue(new Error("Forbidden"));

    await expect(createSubscriberAction(validInput)).rejects.toThrow("Forbidden");

    expect(requirePermissionMock).toHaveBeenCalledWith("subscribers:manage");
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("rejects invalid input without opening a transaction", async () => {
    const result = await createSubscriberAction({
      ...validInput,
      phone: "not a phone",
    });

    expect(result).toMatchObject({
      success: false,
      error: "INVALID_INPUT",
      fieldErrors: { phone: expect.any(Array) },
    });
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it.each([
    ["METERED", null],
    ["FIXED_AMPERE", 10],
  ] as const)("creates a new %s subscriber without edit concurrency data", async (
    planType,
    amperage
  ) => {
    const create = vi.fn().mockResolvedValue({
      id: subscriberId,
      code: validInput.accountNumber,
      name: validInput.name,
      phone: validInput.phone,
      address: validInput.address,
      notes: null,
      routeId,
      routePosition: 1,
      planType,
      amperage,
      status: "ACTIVE",
      createdAt: new Date(updatedAt),
      updatedAt: new Date(updatedAt),
      route: { id: routeId, name: "North", active: true },
    });
    const tx = makeTransaction(create);
    transactionMock.mockImplementation(
      async (operation: unknown) =>
        (
          operation as (
            transaction: Prisma.TransactionClient
          ) => Promise<unknown>
        )(tx)
    );

    await expect(
      createSubscriberAction({ ...validInput, planType, amperage })
    ).resolves.toEqual({
      success: true,
      data: { id: subscriberId },
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ routeId, planType, amperage }),
      })
    );
    expect(transactionMock).toHaveBeenCalledTimes(1);
  });

  it("retries a route-position collision during creation instead of returning an edit conflict", async () => {
    const create = vi
      .fn()
      .mockRejectedValueOnce({
        code: "P2002",
        meta: { target: ["route_id", "route_position"] },
      })
      .mockResolvedValueOnce({
        id: subscriberId,
        code: validInput.accountNumber,
        name: validInput.name,
        phone: validInput.phone,
        address: validInput.address,
        notes: null,
        routeId,
        routePosition: 2,
        planType: "METERED",
        amperage: null,
        status: "ACTIVE",
        createdAt: new Date(updatedAt),
        updatedAt: new Date(updatedAt),
        route: { id: routeId, name: "North", active: true },
      });
    const tx = makeTransaction(create) as unknown as {
      subscriber: { aggregate: Mock };
    };
    tx.subscriber.aggregate
      .mockResolvedValueOnce({ _max: { routePosition: null } })
      .mockResolvedValueOnce({ _max: { routePosition: 1 } });
    transactionMock.mockImplementation(
      async (operation: unknown) =>
        (
          operation as (
            transaction: Prisma.TransactionClient
          ) => Promise<unknown>
        )(tx as unknown as Prisma.TransactionClient)
    );

    await expect(createSubscriberAction(validInput)).resolves.toMatchObject({
      success: true,
      data: { id: subscriberId },
    });
    expect(transactionMock).toHaveBeenCalledTimes(2);
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1]?.[0]).toMatchObject({
      data: { routePosition: 2 },
    });
  });

  it("returns the filtered and paginated subscriber directory", async () => {
    subscriberDelegate.count.mockResolvedValue(0);
    subscriberDelegate.findMany.mockResolvedValue([]);

    const result = await listSubscribersAction({
      search: "AC-100",
      routeId,
      status: "INACTIVE",
      page: 1,
    });

    expect(result).toMatchObject({
      success: true,
      data: { items: [], totalCount: 0, page: 1 },
    });
    expect(subscriberDelegate.count).toHaveBeenCalledWith({
      where: expect.objectContaining({ routeId, status: "INACTIVE" }),
    });
  });

  it("maps duplicate account numbers to a safe domain error", async () => {
    const create = vi.fn().mockRejectedValue({
      code: "P2002",
      meta: { target: ["code"] },
    });
    const tx = makeTransaction(create);
    transactionMock.mockImplementation(
      async (operation: unknown) =>
        (
          operation as (
            transaction: Prisma.TransactionClient
          ) => Promise<unknown>
        )(tx)
    );

    await expect(createSubscriberAction(validInput)).resolves.toEqual({
      success: false,
      error: "DUPLICATE_ACCOUNT_NUMBER",
    });
  });

  it("recognizes the MariaDB adapter's nested subscribers_code_key metadata", async () => {
    const create = vi.fn().mockRejectedValue({
      code: "P2002",
      meta: {
        driverAdapterError: {
          cause: {
            constraint: { index: "subscribers_code_key" },
          },
        },
        modelName: "Subscriber",
      },
    });
    const tx = makeTransaction(create);
    transactionMock.mockImplementation(
      async (operation: unknown) =>
        (
          operation as (
            transaction: Prisma.TransactionClient
          ) => Promise<unknown>
        )(tx)
    );

    await expect(createSubscriberAction(validInput)).resolves.toEqual({
      success: false,
      error: "DUPLICATE_ACCOUNT_NUMBER",
    });
  });

  it("does not misreport unrelated unique conflicts as edit concurrency", async () => {
    const create = vi.fn().mockRejectedValue({
      code: "P2002",
      meta: { target: ["unrelated_unique_field"] },
    });
    const tx = makeTransaction(create);
    transactionMock.mockImplementation(
      async (operation: unknown) =>
        (
          operation as (
            transaction: Prisma.TransactionClient
          ) => Promise<unknown>
        )(tx)
    );

    await expect(createSubscriberAction(validInput)).resolves.toEqual({
      success: false,
      error: "DATABASE_ERROR",
    });
  });

  it("rejects stale edits while preserving update concurrency checks", async () => {
    const create = vi.fn();
    const tx = makeTransaction(create) as unknown as {
      $queryRaw: Mock;
      subscriber: { findUnique: Mock; update: Mock };
    };
    tx.subscriber.findUnique.mockResolvedValue({
      id: subscriberId,
      routeId,
      updatedAt: new Date("2026-01-02T03:04:06.000Z"),
    });
    transactionMock.mockImplementation(
      async (operation: unknown) =>
        (
          operation as (
            transaction: Prisma.TransactionClient
          ) => Promise<unknown>
        )(tx as unknown as Prisma.TransactionClient)
    );

    await expect(
      updateSubscriberAction({
        ...validInput,
        id: subscriberId,
        expectedUpdatedAt: updatedAt,
      })
    ).resolves.toEqual({ success: false, error: "CONCURRENT_CHANGE" });
    expect(tx.subscriber.update).not.toHaveBeenCalled();
  });
});
