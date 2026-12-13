import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@/app/generated/prisma/client";
import {
  createRouteInTransaction,
  deleteRouteInTransaction,
  listRoutesWithCounts,
  reorderRoutesInTransaction,
  RouteServiceError,
  setRouteActiveInTransaction,
  updateRouteInTransaction,
  type RouteView,
} from "./service";

type FakeRoute = RouteView;

function makeRoute(id: string, sortOrder: number): FakeRoute {
  return {
    id,
    name: `Route ${id}`,
    description: null,
    active: true,
    sortOrder,
    subscriberCount: 0,
  };
}

function makeTransaction(
  initialRoutes: FakeRoute[],
  subscriberCount = 0
) {
  const routes = new Map(
    initialRoutes.map((route) => [route.id, { ...route, subscriberCount }])
  );
  const auditEntries: Array<Record<string, unknown>> = [];

  const routeDelegate = {
    aggregate: vi.fn(async () => ({
      _max: {
        sortOrder:
          routes.size === 0
            ? null
            : Math.max(...[...routes.values()].map((route) => route.sortOrder)),
      },
    })),
    create: vi.fn(
      async (args: {
        data: { name: string; description: string | null; sortOrder: number };
      }) => {
        const route = {
          id: "route-new",
          ...args.data,
          active: true,
          subscriberCount: 0,
        };
        routes.set(route.id, route);
        return { ...route, _count: { subscribers: 0 } };
      }
    ),
    findUnique: vi.fn(async (args: { where: { id: string } }) => {
      const route = routes.get(args.where.id);
      return route
        ? { id: route.id, active: route.active, sortOrder: route.sortOrder }
        : null;
    }),
    findUniqueOrThrow: vi.fn(async (args: { where: { id: string } }) => {
      const route = routes.get(args.where.id);
      if (!route) throw new Error("Record not found");
      return { ...route, _count: { subscribers: route.subscriberCount } };
    }),
    update: vi.fn(
      async (args: {
        where: { id: string };
        data: Partial<Pick<FakeRoute, "name" | "description" | "active" | "sortOrder">>;
      }) => {
        const current = routes.get(args.where.id);
        if (!current) throw new Error("Record not found");

        if (
          args.data.sortOrder !== undefined &&
          [...routes.values()].some(
            (route) =>
              route.id !== current.id &&
              route.sortOrder === args.data.sortOrder
          )
        ) {
          throw new Error("Unique sortOrder collision");
        }

        const updated = { ...current, ...args.data };
        routes.set(updated.id, updated);
        return { ...updated, _count: { subscribers: updated.subscriberCount } };
      }
    ),
    delete: vi.fn(async (args: { where: { id: string } }) => {
      const route = routes.get(args.where.id);
      if (!route) throw new Error("Record not found");
      routes.delete(args.where.id);
      return route;
    }),
    findMany: vi.fn(async () =>
      [...routes.values()]
        .sort((left, right) => left.sortOrder - right.sortOrder)
        .map((route) => ({
          id: route.id,
          sortOrder: route.sortOrder,
          name: route.name,
          description: route.description,
          active: route.active,
          _count: { subscribers: route.subscriberCount },
        }))
    ),
  };

  const transaction = {
    $queryRaw: vi.fn(async () => []),
    route: routeDelegate,
    subscriber: {
      count: vi.fn(async () => subscriberCount),
    },
    auditLog: {
      create: vi.fn(async (args: { data: Record<string, unknown> }) => {
        auditEntries.push(args.data);
        return args.data;
      }),
    },
  } as unknown as Prisma.TransactionClient;

  return { transaction, routeDelegate, auditEntries, routes };
}

describe("route transaction services", () => {
  beforeEach(() => vi.clearAllMocks());

  it("assigns the next route order on the server and writes an audit entry", async () => {
    const fake = makeTransaction([makeRoute("route-a", 4)]);

    const route = await createRouteInTransaction(
      fake.transaction,
      "operator-1",
      { name: "New route", description: null }
    );

    expect(route.sortOrder).toBe(5);
    expect(fake.routeDelegate.create).toHaveBeenCalledWith({
      data: { name: "New route", description: null, sortOrder: 5 },
      include: { _count: { select: { subscribers: true } } },
    });
    expect(fake.auditEntries).toEqual([
      {
        actorId: "operator-1",
        action: "route.create",
        entity: "Route",
        entityId: "route-new",
        details: { sortOrder: 5, active: true },
      },
    ]);
  });

  it("blocks deleting a route with subscribers without writing audit data", async () => {
    const fake = makeTransaction([makeRoute("route-a", 1)], 2);

    await expect(
      deleteRouteInTransaction(fake.transaction, "operator-1", "route-a")
    ).rejects.toMatchObject({ code: "HAS_SUBSCRIBERS" });
    expect(fake.routeDelegate.delete).not.toHaveBeenCalled();
    expect(fake.auditEntries).toHaveLength(0);
  });

  it("updates route details and audits the changed field names", async () => {
    const fake = makeTransaction([makeRoute("route-a", 1)]);

    const result = await updateRouteInTransaction(fake.transaction, "operator-1", {
      id: "route-a",
      name: "North Sector",
    });

    expect(result.name).toBe("North Sector");
    expect(fake.auditEntries[0]).toMatchObject({
      action: "route.update",
      entity: "Route",
      entityId: "route-a",
      details: { updatedFields: ["name"] },
    });
  });

  it("returns subscriber counts from Prisma relation-count results", async () => {
    const fake = makeTransaction([makeRoute("route-a", 1)], 7);

    await expect(listRoutesWithCounts(fake.transaction)).resolves.toMatchObject([
      { id: "route-a", subscriberCount: 7 },
    ]);
  });

  it("deletes an empty route and audits the deletion", async () => {
    const fake = makeTransaction([makeRoute("route-a", 1)]);

    await expect(
      deleteRouteInTransaction(fake.transaction, "operator-1", "route-a")
    ).resolves.toEqual({ id: "route-a" });
    expect(fake.auditEntries[0]).toMatchObject({
      actorId: "operator-1",
      action: "route.delete",
      entity: "Route",
      entityId: "route-a",
    });
  });

  it("audits activation and deactivation while retaining subscribers", async () => {
    const fake = makeTransaction([makeRoute("route-a", 1)], 3);

    const deactivated = await setRouteActiveInTransaction(
      fake.transaction,
      "operator-1",
      "route-a",
      false
    );
    const reactivated = await setRouteActiveInTransaction(
      fake.transaction,
      "operator-1",
      "route-a",
      true
    );

    expect(deactivated.active).toBe(false);
    expect(reactivated.active).toBe(true);
    expect(deactivated.subscriberCount).toBe(3);
    expect(fake.auditEntries.map((entry) => entry.action)).toEqual([
      "route.deactivate",
      "route.activate",
    ]);
  });

  it("reorders through a temporary unique range and audits changed positions", async () => {
    const fake = makeTransaction([
      makeRoute("route-a", 1),
      makeRoute("route-b", 2),
      makeRoute("route-c", 3),
    ]);

    const result = await reorderRoutesInTransaction(fake.transaction, "operator-1", {
      routeIds: ["route-b", "route-a", "route-c"],
    });

    expect(result.map((route) => [route.id, route.sortOrder])).toEqual([
      ["route-b", 1],
      ["route-a", 2],
      ["route-c", 3],
    ]);
    expect(fake.auditEntries.map((entry) => entry.action)).toEqual([
      "route.reorder",
      "route.reorder",
    ]);
    expect(fake.routeDelegate.update).toHaveBeenCalledTimes(6);
  });

  it("rejects an incomplete reorder request", async () => {
    const fake = makeTransaction([makeRoute("route-a", 1), makeRoute("route-b", 2)]);

    await expect(
      reorderRoutesInTransaction(fake.transaction, "operator-1", {
        routeIds: ["route-a"],
      })
    ).rejects.toBeInstanceOf(RouteServiceError);
    expect(fake.routeDelegate.update).not.toHaveBeenCalled();
  });
});