import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { Prisma } from "@/app/generated/prisma/client";
import { requirePermission } from "@/app/lib/auth/session";
import { prisma } from "@/app/lib/prisma";
import {
  activateRouteAction,
  createRouteAction,
  deactivateRouteAction,
  deleteRouteAction,
  listRoutesAction,
  reorderRoutesAction,
  updateRouteAction,
} from "./routes";

vi.mock("@/app/lib/auth/session", () => ({
  requirePermission: vi.fn(),
}));
vi.mock("@/app/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
    route: { findMany: vi.fn() },
  },
}));

const requirePermissionMock = vi.mocked(requirePermission);
const transactionMock = prisma.$transaction as unknown as Mock;
const routeId = "f1e2d3c4-b5a6-4789-8abc-def012345678";
const operator = {
  id: "operator-1",
  name: "Operator",
  email: "operator@example.com",
  role: "OPERATOR" as const,
  sessionVersion: 0,
};

function makeRouteTransaction(): Prisma.TransactionClient {
  const route = {
    id: routeId,
    name: "North",
    description: null,
    active: true,
    sortOrder: 1,
    _count: { subscribers: 0 },
  };

  return {
    $queryRaw: vi.fn(async () => []),
    route: {
      findMany: vi
        .fn()
        .mockResolvedValueOnce([{ id: routeId, sortOrder: 1 }])
        .mockResolvedValueOnce([route]),
      update: vi.fn(async () => route),
    },
    auditLog: { create: vi.fn(async () => ({})) },
  } as unknown as Prisma.TransactionClient;
}

describe("route server actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermissionMock.mockResolvedValue(operator);
  });

  it("checks OPERATOR permission in every exported action", async () => {
    requirePermissionMock.mockRejectedValue(new Error("Forbidden"));

    const actions = [
      () => listRoutesAction(),
      () => createRouteAction({ name: "North" }),
      () => updateRouteAction({ id: routeId, name: "New name" }),
      () => activateRouteAction({ id: routeId }),
      () => deactivateRouteAction({ id: routeId }),
      () => deleteRouteAction({ id: routeId }),
      () => reorderRoutesAction({ routeIds: [routeId] }),
    ];

    for (const action of actions) {
      await expect(action()).rejects.toThrow("Forbidden");
    }

    expect(requirePermissionMock).toHaveBeenCalledTimes(actions.length);
    expect(requirePermissionMock).toHaveBeenCalledWith("routes:manage");
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("rejects invalid input before opening a database transaction", async () => {
    const result = await createRouteAction({ name: "  ", active: false });

    expect(result).toMatchObject({ success: false, error: "INVALID_INPUT" });
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("maps duplicate route names to a safe domain error", async () => {
    transactionMock.mockRejectedValue({ code: "P2002" });

    await expect(createRouteAction({ name: "North" })).resolves.toEqual({
      success: false,
      error: "DUPLICATE_NAME",
    });
  });

  it("maps records deleted concurrently to NOT_FOUND", async () => {
    transactionMock.mockRejectedValue({ code: "P2025" });

    await expect(
      updateRouteAction({ id: routeId, name: "Updated" })
    ).resolves.toEqual({ success: false, error: "NOT_FOUND" });
  });

  it("retries serialization conflicts using serializable transactions", async () => {
    const tx = makeRouteTransaction();
    let attempts = 0;
    const isolationLevels: unknown[] = [];

    transactionMock.mockImplementation(
      async (callback: unknown, options: unknown) => {
        attempts += 1;
        isolationLevels.push(
          (options as { isolationLevel?: unknown }).isolationLevel
        );
        if (attempts < 3) throw { code: "P2034" };
        return (callback as (transaction: Prisma.TransactionClient) => Promise<unknown>)(tx);
      }
    );

    const result = await reorderRoutesAction({ routeIds: [routeId] });

    expect(result).toMatchObject({ success: true });
    expect(attempts).toBe(3);
    expect(isolationLevels).toEqual([
      "Serializable",
      "Serializable",
      "Serializable",
    ]);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it("does not report success when the audit insert fails in the transaction", async () => {
    const tx = makeRouteTransaction();
    const route = tx.route as unknown as { aggregate: Mock; create: Mock };
    route.aggregate = vi.fn(async () => ({ _max: { sortOrder: null } }));
    route.create = vi.fn(async () => ({
      id: routeId,
      name: "North",
      description: null,
      active: true,
      sortOrder: 1,
      _count: { subscribers: 0 },
    }));
    const auditLog = tx.auditLog as unknown as { create: Mock };
    auditLog.create = vi.fn().mockRejectedValue(new Error("Audit insert failed"));
    let transactionCommitted = false;

    transactionMock.mockImplementation(
      async (callback: unknown) => {
        try {
          const result = await (
            callback as (transaction: Prisma.TransactionClient) => Promise<unknown>
          )(tx);
          transactionCommitted = true;
          return result;
        } catch (error) {
          transactionCommitted = false;
          throw error;
        }
      }
    );

    const result = await createRouteAction({ name: "North" });

    expect(result).toEqual({ success: false, error: "DATABASE_ERROR" });
    expect(auditLog.create).toHaveBeenCalledOnce();
    expect(transactionCommitted).toBe(false);
  });
});