import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@/app/generated/prisma/client";
import {
  createSubscriberInTransaction,
  listSubscribers,
  setSubscriberActiveInTransaction,
  SubscriberServiceError,
  updateSubscriberInTransaction,
} from "./service";

const routeId = "f1e2d3c4-b5a6-4789-8abc-def012345678";
const secondRouteId = "a1b2c3d4-e5f6-4789-8abc-def012345678";
const subscriberId = "b1c2d3e4-f5a6-4789-8abc-def012345678";
const createdAt = new Date("2026-01-02T03:04:05.000Z");

type DbSubscriber = {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  address: string | null;
  notes: string | null;
  routeId: string;
  routePosition: number;
  planType: "METERED" | "FIXED_AMPERE";
  amperage: number | null;
  status: "ACTIVE" | "INACTIVE";
  createdAt: Date;
  updatedAt: Date;
  route: { id: string; name: string; active: boolean };
};

function makeSubscriber(
  overrides: Partial<DbSubscriber> = {}
): DbSubscriber {
  const selectedRouteId = overrides.routeId ?? routeId;
  return {
    id: subscriberId,
    code: "AC-100",
    name: "Subscriber Example",
    phone: "+961 70 123 456",
    address: "Main Street",
    notes: null,
    routeId: selectedRouteId,
    routePosition: 1,
    planType: "METERED",
    amperage: null,
    status: "ACTIVE",
    createdAt,
    updatedAt: createdAt,
    route: {
      id: selectedRouteId,
      name: selectedRouteId === routeId ? "North" : "South",
      active: true,
    },
    ...overrides,
  };
}

function makeTransaction() {
  const auditEntries: Array<Record<string, unknown>> = [];
  const queryRaw = vi.fn(async () => [{ id: routeId }]);
  const subscriber = {
    aggregate: vi.fn(async () => ({ _max: { routePosition: 4 } })),
    count: vi.fn(async () => 0),
    create: vi.fn(async () => makeSubscriber({ routePosition: 5 })),
    findMany: vi.fn(async (): Promise<DbSubscriber[]> => []),
    findUnique: vi.fn(async () => makeSubscriber()),
    update: vi.fn(
      async (args: { where: { id: string }; data: Record<string, unknown> }) => {
        void args;
        return makeSubscriber();
      }
    ),
  };
  const transaction = {
    $queryRaw: queryRaw,
    auditLog: {
      create: vi.fn(async (args: { data: Record<string, unknown> }) => {
        auditEntries.push(args.data);
        return args.data;
      }),
    },
    route: { findMany: vi.fn(async () => []) },
    subscriber,
  } as unknown as Prisma.TransactionClient;

  return { transaction, subscriber, auditEntries, queryRaw };
}

describe("subscriber services", () => {
  beforeEach(() => vi.clearAllMocks());

  it("searches account number, name, and phone with route/status filters and pagination", async () => {
    const fake = makeTransaction();
    fake.subscriber.count.mockResolvedValue(60);

    const result = await listSubscribers(fake.transaction, {
      search: "AC-100",
      routeId,
      status: "INACTIVE",
      page: 2,
    });

    expect(fake.subscriber.count).toHaveBeenCalledWith({
      where: {
        routeId,
        status: "INACTIVE",
        OR: [
          { code: { contains: "AC-100" } },
          { name: { contains: "AC-100" } },
          { phone: { contains: "AC-100" } },
        ],
      },
    });
    expect(fake.subscriber.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 25, take: 25 })
    );
    expect(result).toMatchObject({
      totalCount: 60,
      page: 2,
      totalPages: 3,
    });
  });

  it("clamps a stale page number to the last available page", async () => {
    const fake = makeTransaction();
    fake.subscriber.count.mockResolvedValue(26);

    const result = await listSubscribers(fake.transaction, {
      search: "",
      routeId: null,
      status: "ALL",
      page: 10,
    });

    expect(result).toMatchObject({ page: 2, totalPages: 2 });
    expect(fake.subscriber.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 25, take: 25 })
    );
  });

  it("returns an empty first page when no subscribers exist", async () => {
    const fake = makeTransaction();

    await expect(
      listSubscribers(fake.transaction, {
        search: "",
        routeId: null,
        status: "ALL",
        page: 1,
      })
    ).resolves.toMatchObject({
      items: [],
      totalCount: 0,
      page: 1,
      totalPages: 1,
    });
  });

  it("loads existing subscribers without returning notes or service-plan details", async () => {
    const fake = makeTransaction();
    fake.subscriber.count.mockResolvedValue(1);
    fake.subscriber.findMany.mockResolvedValue([
      makeSubscriber({ notes: "Internal note", planType: "FIXED_AMPERE", amperage: 10 }),
    ]);

    const result = await listSubscribers(fake.transaction, {
      search: "",
      routeId: null,
      status: "ALL",
      page: 1,
    });

    expect(result.items).toEqual([
      {
        id: subscriberId,
        accountNumber: "AC-100",
        name: "Subscriber Example",
        phone: "+961 70 123 456",
        address: "Main Street",
        routeId,
        routeName: "North",
        routeActive: true,
        status: "ACTIVE",
      },
    ]);
  });

  it("creates a subscriber with the next route position and writes a non-PII audit entry", async () => {
    const fake = makeTransaction();
    fake.subscriber.create.mockResolvedValue(
      makeSubscriber({
        code: "AC-200",
        routePosition: 5,
        planType: "FIXED_AMPERE",
        amperage: 10,
      })
    );

    const result = await createSubscriberInTransaction(
      fake.transaction,
      "operator-1",
      {
        accountNumber: "AC-200",
        name: "New Subscriber",
        phone: "+961 70 123 456",
        address: "New Street",
        notes: null,
        routeId,
        planType: "FIXED_AMPERE",
        amperage: 10,
      }
    );

    expect(fake.subscriber.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          code: "AC-200",
          routeId,
          routePosition: 5,
          planType: "FIXED_AMPERE",
          amperage: 10,
          status: "ACTIVE",
        }),
      })
    );
    expect(result.accountNumber).toBe("AC-200");
    expect(fake.auditEntries).toEqual([
      {
        actorId: "operator-1",
        action: "subscriber.create",
        entity: "Subscriber",
        entityId: subscriberId,
        details: { routeId, planType: "FIXED_AMPERE" },
      },
    ]);
  });

  it("rejects route assignment when the selected route no longer exists", async () => {
    const fake = makeTransaction();
    fake.queryRaw.mockResolvedValue([]);

    await expect(
      createSubscriberInTransaction(fake.transaction, "operator-1", {
        accountNumber: "AC-200",
        name: "New Subscriber",
        phone: "+961 70 123 456",
        address: "New Street",
        notes: null,
        routeId,
        planType: "METERED",
        amperage: null,
      })
    ).rejects.toMatchObject({ code: "ROUTE_NOT_FOUND" });
    expect(fake.subscriber.create).not.toHaveBeenCalled();
    expect(fake.auditEntries).toHaveLength(0);
  });

  it("updates subscriber details and route assignment without deleting historical links", async () => {
    const fake = makeTransaction();
    fake.subscriber.findUnique.mockResolvedValue(
      makeSubscriber({ routeId, routePosition: 1 })
    );
    fake.queryRaw.mockResolvedValue([{ id: secondRouteId }]);
    fake.subscriber.aggregate.mockResolvedValue({
      _max: { routePosition: 2 },
    });
    fake.subscriber.update.mockResolvedValue(
      makeSubscriber({
        code: "AC-101",
        routeId: secondRouteId,
        routePosition: 3,
        name: "Updated Subscriber",
      })
    );

    await updateSubscriberInTransaction(fake.transaction, "operator-1", {
      id: subscriberId,
      expectedUpdatedAt: createdAt.toISOString(),
      accountNumber: "AC-101",
      name: "Updated Subscriber",
      phone: "+961 70 987 654",
      address: "Updated Street",
      notes: "Updated notes",
      routeId: secondRouteId,
      planType: "METERED",
      amperage: null,
    });

    expect(fake.subscriber.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: subscriberId },
        data: expect.objectContaining({
          code: "AC-101",
          routeId: secondRouteId,
          routePosition: 3,
        }),
      })
    );
    expect(fake.queryRaw).toHaveBeenCalledTimes(2);
    const updateData = fake.subscriber.update.mock.calls[0]?.[0];
    expect(updateData?.data).not.toHaveProperty("readings");
    expect(updateData?.data).not.toHaveProperty("bills");
    expect(fake.auditEntries[0]).toMatchObject({
      action: "subscriber.update",
      entity: "Subscriber",
      entityId: subscriberId,
      details: {
        updatedFields: expect.arrayContaining(["accountNumber", "routeId"]),
        previousRouteId: routeId,
        routeId: secondRouteId,
      },
    });

  });

  it("rejects a stale subscriber edit before changing data", async () => {
    const fake = makeTransaction();
    fake.subscriber.findUnique.mockResolvedValue(
      makeSubscriber({ updatedAt: new Date("2026-01-02T03:04:06.000Z") })
    );

    await expect(
      updateSubscriberInTransaction(fake.transaction, "operator-1", {
        id: subscriberId,
        expectedUpdatedAt: createdAt.toISOString(),
        accountNumber: "AC-101",
        name: "Updated Subscriber",
        phone: "+961 70 987 654",
        address: "Updated Street",
        notes: "Updated notes",
        routeId,
        planType: "METERED",
        amperage: null,
      })
    ).rejects.toMatchObject({ code: "CONCURRENT_CHANGE" });
    expect(fake.subscriber.update).not.toHaveBeenCalled();
    expect(fake.auditEntries).toHaveLength(0);
  });

  it("activates and deactivates without deleting subscriber history", async () => {
    const fake = makeTransaction();
    fake.subscriber.findUnique
      .mockResolvedValueOnce(makeSubscriber({ status: "ACTIVE" }))
      .mockResolvedValueOnce(makeSubscriber({ status: "INACTIVE" }));
    fake.subscriber.update
      .mockResolvedValueOnce(makeSubscriber({ status: "INACTIVE" }))
      .mockResolvedValueOnce(makeSubscriber({ status: "ACTIVE" }));

    await setSubscriberActiveInTransaction(
      fake.transaction,
      "operator-1",
      subscriberId,
      false
    );
    await setSubscriberActiveInTransaction(
      fake.transaction,
      "operator-1",
      subscriberId,
      true
    );

    expect(fake.subscriber.update).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ data: { status: "INACTIVE" } })
    );
    expect(fake.subscriber.update).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ data: { status: "ACTIVE" } })
    );
    expect(fake.auditEntries.map((entry) => entry.action)).toEqual([
      "subscriber.deactivate",
      "subscriber.activate",
    ]);
    expect(fake.auditEntries[0]).toMatchObject({
      details: { previousStatus: "ACTIVE", status: "INACTIVE" },
    });
    expect(fake.subscriber).not.toHaveProperty("delete");
  });

  it("rejects a no-op status change", async () => {
    const fake = makeTransaction();
    fake.subscriber.findUnique.mockResolvedValue(makeSubscriber());

    await expect(
      setSubscriberActiveInTransaction(
        fake.transaction,
        "operator-1",
        subscriberId,
        true
      )
    ).rejects.toBeInstanceOf(SubscriberServiceError);
    expect(fake.subscriber.update).not.toHaveBeenCalled();
    expect(fake.auditEntries).toHaveLength(0);
  });
});
