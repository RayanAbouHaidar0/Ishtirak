import { beforeEach, describe, expect, it, vi } from "vitest";
import { requirePermission } from "@/app/lib/auth/session";
import { prisma } from "@/app/lib/prisma";
import {
  generateBillsAction,
  listBillsAction,
  previewBillsAction,
} from "./billing";

vi.mock("@/app/lib/auth/session", () => ({ requirePermission: vi.fn() }));
vi.mock("@/app/lib/prisma", () => ({
  prisma: {
    bill: { findMany: vi.fn(), findUnique: vi.fn(), createMany: vi.fn() },
    billBalanceTransfer: { createMany: vi.fn() },
    payment: { groupBy: vi.fn() },
    reading: { findMany: vi.fn() },
    route: { findMany: vi.fn() },
    subscriber: { findMany: vi.fn() },
    subscriptionHistory: { findMany: vi.fn() },
    tariff: { findUnique: vi.fn() },
    auditLog: { createMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const requirePermissionMock = vi.mocked(requirePermission);
const transactionMock = vi.mocked(prisma.$transaction);
const operator = {
  id: "operator-1",
  name: "Operator",
  email: "operator@example.com",
  role: "OPERATOR" as const,
  sessionVersion: 0,
};

describe("billing actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermissionMock.mockResolvedValue(operator);
  });

  it("requires billing permission before listing or previewing bills", async () => {
    requirePermissionMock.mockRejectedValue(new Error("Forbidden"));

    await expect(listBillsAction({})).rejects.toThrow("Forbidden");
    await expect(previewBillsAction({ billingMonth: "2026-12" })).rejects.toThrow("Forbidden");
  });

  it("rejects malformed generation input before opening a transaction", async () => {
    await expect(generateBillsAction({ billingMonth: "2026-13" })).resolves.toMatchObject({
      success: false,
      error: "INVALID_INPUT",
    });
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("retries serializable conflicts and returns a visible concurrent-generation error", async () => {
    transactionMock.mockRejectedValue({ code: "P2034" });

    await expect(generateBillsAction({ billingMonth: "2026-12" })).resolves.toMatchObject({
      success: false,
      error: "CONCURRENT_GENERATION",
    });
    expect(transactionMock).toHaveBeenCalledTimes(3);
    expect(transactionMock).toHaveBeenLastCalledWith(
      expect.any(Function),
      expect.objectContaining({ isolationLevel: "Serializable" })
    );
  });
});
