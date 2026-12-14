import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { Prisma } from "@/app/generated/prisma/client";
import { requirePermission } from "@/app/lib/auth/session";
import { prisma } from "@/app/lib/prisma";
import {
  createSubscriberAction,
  listSubscribersAction,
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

function makeTransaction(create: Mock) {
  return {
    $queryRaw: vi.fn(async () => [{ id: routeId }]),
    auditLog: { create: vi.fn(async () => ({})) },
    subscriber: {
      aggregate: vi.fn(async () => ({ _max: { routePosition: null } })),
      create,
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

  it("does not map other unique conflicts to duplicate account numbers", async () => {
    const create = vi.fn().mockRejectedValue({
      code: "P2002",
      meta: { target: ["route_id", "route_position"] },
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
      error: "CONCURRENT_CHANGE",
    });
  });
});
