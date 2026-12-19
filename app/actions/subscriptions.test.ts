import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { Prisma } from "@/app/generated/prisma/client";
import { requirePermission } from "@/app/lib/auth/session";
import { prisma } from "@/app/lib/prisma";
import {
  changeSubscriptionAmperageAction,
  changeSubscriptionStatusAction,
  createSubscriptionAction,
  listSubscriptionsAction,
} from "./subscriptions";

vi.mock("@/app/lib/auth/session", () => ({
  requirePermission: vi.fn(),
}));
vi.mock("@/app/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
    subscription: {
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
const subscriberId = "f1e2d3c4-b5a6-4789-8abc-def012345678";
const subscriptionId = "a1b2c3d4-e5f6-4789-8abc-def012345678";
const priceId = "11111111-2222-4333-8444-555555555555";
const replacementPriceId = "22222222-3333-4444-8555-666666666666";
const actor = {
  id: "operator-1",
  name: "Operator",
  email: "operator@example.com",
  role: "OPERATOR" as const,
  sessionVersion: 0,
};

function today() {
  return new Date().toISOString().slice(0, 10);
}

function dateOffset(days: number) {
  const date = new Date(`${today()}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function makeTransaction() {
  const subscription = {
    id: subscriptionId,
    subscriberId,
    status: "ACTIVE",
    amperage: 10,
    monthlyPrice: "40.00",
    tariffAmpPriceId: priceId,
  };
  return {
    $queryRaw: vi.fn(async () => [{ id: subscriberId }]),
    subscriber: {
      findUnique: vi.fn(async () => ({
        id: subscriberId,
        planType: "FIXED_AMPERE",
        status: "ACTIVE",
      })),
    },
    subscription: {
      findUnique: vi.fn(async (args: { where: Record<string, string> }) =>
        "openSubscriberId" in args.where ? null : subscription
      ),
      create: vi.fn(async () => ({ id: subscriptionId, subscriberId })),
      update: vi.fn(async () => ({ id: subscriptionId })),
    },
    tariff: {
      findFirst: vi.fn(async () => ({ id: "tariff-id" })),
    },
    tariffAmpPrice: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === replacementPriceId
          ? {
              id: replacementPriceId,
              amperage: 15,
              monthlyPrice: "55.25",
              tariffId: "tariff-id",
            }
          : {
              id: priceId,
              amperage: 10,
              monthlyPrice: "40.00",
              tariffId: "tariff-id",
            }
      ),
    },
    subscriptionHistory: {
      findFirst: vi.fn(async () => null),
      create: vi.fn(async () => ({})),
    },
    auditLog: {
      create: vi.fn(async () => ({})),
    },
  } as unknown as Prisma.TransactionClient;
}

function useTransaction(tx: Prisma.TransactionClient) {
  transactionMock.mockImplementation(
    async (operation: unknown) =>
      (
        operation as (
          transaction: Prisma.TransactionClient
        ) => Promise<unknown>
      )(tx)
  );
}

describe("subscription server actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermissionMock.mockResolvedValue(actor);
  });

  it("requires subscription management permission before writing", async () => {
    requirePermissionMock.mockRejectedValue(new Error("Forbidden"));

    await expect(createSubscriptionAction({
      subscriberId,
      tariffAmpPriceId: priceId,
      effectiveDate: today(),
    })).rejects.toThrow("Forbidden");

    expect(requirePermissionMock).toHaveBeenCalledWith("subscribers:manage");
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("rejects malformed or future effective dates before opening a transaction", async () => {
    const invalid = await createSubscriptionAction({
      subscriberId,
      tariffAmpPriceId: priceId,
      effectiveDate: "not-a-date",
    });
    const tx = makeTransaction();
    useTransaction(tx);
    const future = await createSubscriptionAction({
      subscriberId,
      tariffAmpPriceId: priceId,
      effectiveDate: dateOffset(1),
    });

    expect(invalid).toMatchObject({ success: false, error: "INVALID_INPUT" });
    expect(future).toMatchObject({ success: false, error: "FUTURE_EFFECTIVE_DATE" });
    expect(transactionMock).toHaveBeenCalledTimes(1);
  });

  it("stores the server-selected locked tariff price as a subscription snapshot", async () => {
    const tx = makeTransaction();
    useTransaction(tx);

    const result = await createSubscriptionAction({
      subscriberId,
      tariffAmpPriceId: priceId,
      effectiveDate: today(),
    });

    expect(result).toEqual({ success: true, data: { id: subscriptionId, subscriberId } });
    expect(tx.subscription.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        amperage: 10,
        monthlyPrice: "40.00",
        tariffAmpPriceId: priceId,
        openSubscriberId: subscriberId,
        history: {
          create: expect.objectContaining({
            event: "CREATED",
            monthlyPrice: "40.00",
            actorId: actor.id,
          }),
        },
      }),
    }));
    expect(tx.tariff.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: "LOCKED" },
      orderBy: { billingMonth: "desc" },
    }));
    expect(tx.auditLog.create).toHaveBeenCalled();
  });

  it("rejects subscribers that are missing or do not use fixed amperage", async () => {
    const missing = makeTransaction();
    vi.mocked(missing.subscriber.findUnique).mockResolvedValue(null);
    useTransaction(missing);
    await expect(createSubscriptionAction({
      subscriberId,
      tariffAmpPriceId: priceId,
      effectiveDate: today(),
    })).resolves.toMatchObject({ success: false, error: "SUBSCRIBER_NOT_FOUND" });

    const metered = makeTransaction();
    vi.mocked(metered.subscriber.findUnique).mockResolvedValue({
      id: subscriberId,
      planType: "METERED",
      status: "ACTIVE",
    } as never);
    useTransaction(metered);
    await expect(createSubscriptionAction({
      subscriberId,
      tariffAmpPriceId: priceId,
      effectiveDate: today(),
    })).resolves.toMatchObject({ success: false, error: "SUBSCRIBER_PLAN_UNSUPPORTED" });
  });

  it("rejects subscriptions for inactive subscribers", async () => {
    const tx = makeTransaction();
    vi.mocked(tx.subscriber.findUnique).mockResolvedValue({
      id: subscriberId,
      planType: "FIXED_AMPERE",
      status: "INACTIVE",
    } as never);
    useTransaction(tx);

    await expect(createSubscriptionAction({
      subscriberId,
      tariffAmpPriceId: priceId,
      effectiveDate: today(),
    })).resolves.toMatchObject({
      success: false,
      error: "SUBSCRIBER_INACTIVE",
    });
    expect(tx.subscription.create).not.toHaveBeenCalled();
  });

  it("rejects unavailable amperage and a second open subscription", async () => {
    const badPrice = makeTransaction();
    vi.mocked(badPrice.tariffAmpPrice.findUnique).mockResolvedValue(null);
    useTransaction(badPrice);
    await expect(createSubscriptionAction({
      subscriberId,
      tariffAmpPriceId: replacementPriceId,
      effectiveDate: today(),
    })).resolves.toMatchObject({ success: false, error: "AMPERAGE_UNAVAILABLE" });

    const existing = makeTransaction();
    vi.mocked(existing.subscription.findUnique).mockResolvedValue({
      id: subscriptionId,
    } as never);
    useTransaction(existing);
    await expect(createSubscriptionAction({
      subscriberId,
      tariffAmpPriceId: priceId,
      effectiveDate: today(),
    })).resolves.toMatchObject({ success: false, error: "OPEN_SUBSCRIPTION_EXISTS" });
  });

  it("maps MariaDB adapter metadata for the open-subscriber unique constraint", async () => {
    const tx = makeTransaction();
    vi.mocked(tx.subscription.create).mockRejectedValue({
      code: "P2002",
      meta: {
        driverAdapterError: {
          cause: {
            constraint: { index: "subscriptions_open_subscriber_id_key" },
          },
        },
        modelName: "Subscription",
      },
    });
    useTransaction(tx);

    await expect(createSubscriptionAction({
      subscriberId,
      tariffAmpPriceId: priceId,
      effectiveDate: today(),
    })).resolves.toMatchObject({
      success: false,
      error: "OPEN_SUBSCRIPTION_EXISTS",
    });
  });

  it("does not label unrelated unique constraint errors as concurrency conflicts", async () => {
    const tx = makeTransaction();
    vi.mocked(tx.subscription.create).mockRejectedValue({
      code: "P2002",
      meta: {
        driverAdapterError: {
          cause: {
            constraint: { index: "unrelated_unique_key" },
          },
        },
        modelName: "Subscription",
      },
    });
    useTransaction(tx);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(createSubscriptionAction({
      subscriberId,
      tariffAmpPriceId: priceId,
      effectiveDate: today(),
    })).resolves.toMatchObject({ success: false, error: "DATABASE_ERROR" });
    consoleError.mockRestore();
  });

  it("rejects an event date earlier than the subscriber's latest event", async () => {
    const tx = makeTransaction();
    vi.mocked(tx.subscriptionHistory.findFirst).mockResolvedValue({
      effectiveAt: new Date(`${today()}T00:00:00.000Z`),
    } as never);
    useTransaction(tx);

    await expect(createSubscriptionAction({
      subscriberId,
      tariffAmpPriceId: priceId,
      effectiveDate: dateOffset(-1),
    })).resolves.toMatchObject({ success: false, error: "EFFECTIVE_DATE_ORDER" });
    expect(tx.subscription.create).not.toHaveBeenCalled();
  });

  it("records amperage changes using the latest tariff and appends history", async () => {
    const tx = makeTransaction();
    useTransaction(tx);

    await expect(changeSubscriptionAmperageAction({
      subscriptionId,
      tariffAmpPriceId: replacementPriceId,
      effectiveDate: today(),
    })).resolves.toMatchObject({ success: true, data: { id: subscriptionId } });
    expect(tx.subscription.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ amperage: 15, monthlyPrice: "55.25" }),
    }));
    expect(tx.subscriptionHistory.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        event: "AMPERAGE_CHANGED",
        status: "ACTIVE",
        amperage: 15,
        monthlyPrice: "55.25",
      }),
    }));
  });

  it.each([
    ["SUSPEND", "SUSPENDED"],
    ["REACTIVATE", "ACTIVE"],
    ["TERMINATE", "TERMINATED"],
  ] as const)("records the %s status transition", async (operation, status) => {
    const tx = makeTransaction();
    if (operation === "REACTIVATE") {
      vi.mocked(tx.subscription.findUnique).mockResolvedValue({
        id: subscriptionId,
        subscriberId,
        status: "SUSPENDED",
        amperage: 10,
        monthlyPrice: "40.00",
        tariffAmpPriceId: priceId,
      } as never);
    }
    useTransaction(tx);

    await expect(changeSubscriptionStatusAction({
      subscriptionId,
      operation,
      effectiveDate: today(),
    })).resolves.toMatchObject({ success: true, data: { status } });
    expect(tx.subscriptionHistory.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status }),
    }));
    expect(tx.auditLog.create).toHaveBeenCalled();
    if (operation === "SUSPEND") {
      expect(tx.subscription.update).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: subscriptionId },
        data: { status: "SUSPENDED" },
      }));
    }
    if (operation === "TERMINATE") {
      expect(tx.subscription.update).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ status: "TERMINATED", openSubscriberId: null }),
      }));
    }
  });

  it("rejects reactivating a terminated subscription", async () => {
    const tx = makeTransaction();
    vi.mocked(tx.subscription.findUnique).mockResolvedValue({
      id: subscriptionId,
      subscriberId,
      status: "TERMINATED",
      amperage: 10,
      monthlyPrice: "40.00",
      tariffAmpPriceId: priceId,
    } as never);
    useTransaction(tx);

    await expect(changeSubscriptionStatusAction({
      subscriptionId,
      operation: "REACTIVATE",
      effectiveDate: today(),
    })).resolves.toMatchObject({ success: false, error: "INVALID_TRANSITION" });
    expect(tx.subscription.update).not.toHaveBeenCalled();
    expect(tx.subscriptionHistory.create).not.toHaveBeenCalled();
  });

  it("filters by subscriber name or phone and subscription status", async () => {
    const subscriptionDelegate = prisma.subscription as unknown as {
      count: Mock;
      findMany: Mock;
    };
    subscriptionDelegate.count.mockResolvedValue(0);
    subscriptionDelegate.findMany.mockResolvedValue([]);

    const result = await listSubscriptionsAction({
      search: "Taylor",
      status: "SUSPENDED",
      page: 1,
    });

    expect(result).toMatchObject({
      success: true,
      data: { items: [], totalCount: 0 },
    });
    expect(subscriptionDelegate.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        status: "SUSPENDED",
        subscriber: {
          is: {
            OR: [
              { name: { contains: "Taylor" } },
              { phone: { contains: "Taylor" } },
            ],
          },
        },
      }),
    });
  });

  it("returns failure when a required audit write fails within the transaction", async () => {
    const tx = makeTransaction();
    vi.mocked(tx.auditLog.create).mockRejectedValue(new Error("audit write failed"));
    useTransaction(tx);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(createSubscriptionAction({
      subscriberId,
      tariffAmpPriceId: priceId,
      effectiveDate: today(),
    })).resolves.toMatchObject({ success: false, error: "DATABASE_ERROR" });
    expect(transactionMock).toHaveBeenCalledTimes(1);
    consoleError.mockRestore();
  });
});
