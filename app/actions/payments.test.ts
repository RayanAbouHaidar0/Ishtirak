import { beforeEach, describe, expect, it, vi } from "vitest";
import { requirePermission } from "@/app/lib/auth/session";
import { prisma } from "@/app/lib/prisma";
import {
  getPaymentReceiptAction,
  recordPaymentAction,
} from "./payments";

vi.mock("@/app/lib/auth/session", () => ({ requirePermission: vi.fn() }));
vi.mock("@/app/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
    payment: { findUnique: vi.fn() },
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const requirePermissionMock = vi.mocked(requirePermission);
const transactionMock = vi.mocked(prisma.$transaction);
const actor = {
  id: "c1e2d3f4-a5b6-4789-8abc-def012345678",
  name: "Collector",
  email: "collector@example.com",
  role: "COLLECTOR" as const,
  sessionVersion: 0,
};
const billId = "f1e2d3c4-b5a6-4789-8abc-def012345678";

describe("payment server actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermissionMock.mockResolvedValue(actor);
  });

  it("requires receipt permission to view a receipt", async () => {
    requirePermissionMock.mockRejectedValue(new Error("Forbidden"));

    await expect(getPaymentReceiptAction({ id: billId })).rejects.toThrow("Forbidden");
    expect(requirePermissionMock).toHaveBeenCalledWith("receipts:issue");
  });

  it("rejects malformed or zero-value payments before opening a transaction", async () => {
    await expect(recordPaymentAction({
      clientUuid: "d1e2f3a4-b5c6-4789-8abc-def012345678",
      billId,
      amount: "0.00",
    })).resolves.toMatchObject({ success: false, error: "INVALID_INPUT" });
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("retries serializable conflicts and returns a visible concurrent-update error", async () => {
    transactionMock.mockRejectedValue({ code: "P2034" });

    await expect(recordPaymentAction({
      clientUuid: "d1e2f3a4-b5c6-4789-8abc-def012345678",
      billId,
      amount: "10.00",
    })).resolves.toMatchObject({ success: false, error: "CONCURRENT_UPDATE" });
    expect(transactionMock).toHaveBeenCalledTimes(3);
  });
});
