import { beforeEach, describe, expect, it, vi } from "vitest";
import { requirePermission } from "@/app/lib/auth/session";
import { prisma } from "@/app/lib/prisma";
import {
  activateTariffAction,
  createTariffAction,
  listPricesAction,
  updateDraftTariffAction,
  updatePricesAction,
} from "./prices";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/app/lib/auth/session", () => ({ requirePermission: vi.fn() }));
vi.mock("@/app/lib/prisma", () => ({
  prisma: {
    tariff: { findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    tariffAmpPrice: { deleteMany: vi.fn(), createMany: vi.fn() },
    auditLog: { create: vi.fn() },
    $transaction: vi.fn(),
  },
}));

const requirePermissionMock = vi.mocked(requirePermission);
const findManyMock = vi.mocked(prisma.tariff.findMany);
const transactionMock = vi.mocked(prisma.$transaction);
const tariffId = "f1e2d3c4-b5a6-4789-8abc-def012345678";

const operator = {
  id: "operator-1",
  name: "Owner",
  email: "owner@example.com",
  role: "OPERATOR" as const,
  sessionVersion: 0,
};

describe("tariff price actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermissionMock.mockResolvedValue(operator);
  });

  it("requires OPERATOR tariff permission to list prices", async () => {
    requirePermissionMock.mockRejectedValue(new Error("Forbidden"));
    await expect(listPricesAction()).rejects.toThrow("Forbidden");
  });

  it("lists existing tariff values without exposing extra fields", async () => {
    findManyMock.mockResolvedValue([
      {
        id: tariffId,
        billingMonth: new Date("2026-12-01T00:00:00.000Z"),
        kwhRate: { toString: () => "0.2500" },
        fixedFee: { toString: () => "12.50" },
        status: "LOCKED",
        _count: { bills: 2 },
        ampPrices: [{ id: "amp-1", amperage: 10, monthlyPrice: { toString: () => "25.00" } }],
      },
    ] as never);

    await expect(listPricesAction()).resolves.toEqual({
      success: true,
      tariffs: [
        {
          id: tariffId,
          billingMonth: "2026-12",
          kwhRate: "0.2500",
          fixedFee: "12.50",
          status: "LOCKED",
          billCount: 2,
          ampPrices: [{ id: "amp-1", amperage: 10, monthlyPrice: "25.00" }],
        },
      ],
    });
  });

  it("rejects negative and invalid price values", async () => {
    await expect(updatePricesAction({
      tariffId,
      kwhRate: "-1",
      fixedFee: "12.50",
      ampPrices: [],
    })).resolves.toMatchObject({ success: false });
  });

  it("updates a tariff and creates audit data transactionally", async () => {
    vi.mocked(prisma.tariff.findUnique).mockResolvedValue({
      billingMonth: new Date("2026-12-01T00:00:00.000Z"),
    } as never);
    transactionMock.mockImplementation(async (callback: unknown) => {
      const tx = {
        tariff: {
          findUnique: vi.fn().mockResolvedValue({
            id: tariffId,
            kwhRate: { toString: () => "0.2500" },
            fixedFee: { toString: () => "12.50" },
            billingMonth: new Date("2026-12-01T00:00:00.000Z"),
            status: "DRAFT",
            _count: { bills: 0 },
            ampPrices: [],
          }),
          update: vi.fn().mockResolvedValue({ id: tariffId }),
        },
        tariffAmpPrice: {
          deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
          createMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        auditLog: { create: vi.fn().mockResolvedValue({}) },
      };
      return (callback as (transaction: unknown) => Promise<unknown>)(tx);
    });

    await expect(updatePricesAction({
      tariffId,
      kwhRate: "0.3000",
      fixedFee: "13.00",
      ampPrices: [{ amperage: 10, monthlyPrice: "27.50" }],
    })).resolves.toEqual({ success: true, message: "Draft tariff updated." });
  });

  it("returns not-found instead of updating a missing tariff", async () => {
    vi.mocked(prisma.tariff.findUnique).mockResolvedValue(null as never);
    transactionMock.mockImplementation(async (callback: unknown) => {
      const tx = {
        tariff: { findUnique: vi.fn().mockResolvedValue(null) },
      };
      return (callback as (transaction: unknown) => Promise<unknown>)(tx);
    });

    await expect(updatePricesAction({
      tariffId,
      kwhRate: "0.3000",
      fixedFee: "13.00",
      ampPrices: [],
    })).resolves.toMatchObject({ success: false });
  });

  it("creates a unique-month draft tariff and audits the creation", async () => {
    transactionMock.mockImplementation(async (callback: unknown) => {
      const tx = {
        tariff: { create: vi.fn().mockResolvedValue({ id: tariffId }) },
        auditLog: { create: vi.fn().mockResolvedValue({}) },
      };
      return (callback as (transaction: unknown) => Promise<unknown>)(tx);
    });

    await expect(createTariffAction({
      billingMonth: "2027-01",
      kwhRate: "0.2500",
      fixedFee: "12.50",
      ampPrices: [{ amperage: 10, monthlyPrice: "25.00" }],
    })).resolves.toEqual({ success: true, message: "Draft tariff created." });
  });

  it("maps duplicate billing months and refuses locked/bill-used edits", async () => {
    transactionMock.mockRejectedValue({ code: "P2002" });
    await expect(createTariffAction({
      billingMonth: "2027-01",
      kwhRate: "0.2500",
      fixedFee: "12.50",
      ampPrices: [{ amperage: 10, monthlyPrice: "25.00" }],
    })).resolves.toMatchObject({ success: false });

    transactionMock.mockImplementation(async (callback: unknown) => {
      const tx = {
        tariff: {
          findUnique: vi.fn().mockResolvedValue({
            id: tariffId,
            status: "LOCKED",
            _count: { bills: 0 },
            ampPrices: [],
          }),
        },
      };
      return (callback as (transaction: unknown) => Promise<unknown>)(tx);
    });
    await expect(updateDraftTariffAction({
      tariffId,
      billingMonth: "2026-12",
      kwhRate: "0.3000",
      fixedFee: "13.00",
      ampPrices: [{ amperage: 10, monthlyPrice: "27.50" }],
    })).resolves.toMatchObject({ success: false, error: "Locked tariffs cannot be modified." });
  });

  it("activates only a draft tariff containing amperage prices and audits it", async () => {
    transactionMock.mockImplementation(async (callback: unknown) => {
      const tx = {
        tariff: {
          findUnique: vi.fn().mockResolvedValue({
            id: tariffId,
            billingMonth: new Date("2027-01-01T00:00:00.000Z"),
            status: "DRAFT",
            ampPrices: [{ id: "amp-1" }],
            _count: { bills: 0 },
          }),
          update: vi.fn().mockResolvedValue({}),
        },
        auditLog: { create: vi.fn().mockResolvedValue({}) },
      };
      return (callback as (transaction: unknown) => Promise<unknown>)(tx);
    });

    await expect(activateTariffAction({ tariffId })).resolves.toMatchObject({
      success: true,
      message: "Tariff locked for this billing month.",
    });
  });
});
