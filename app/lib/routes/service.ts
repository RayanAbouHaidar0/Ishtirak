import type { Prisma } from "@/app/generated/prisma/client";
import type {
  CreateRouteInput,
  ReorderRoutesInput,
  UpdateRouteInput,
} from "./validation";

export type RouteView = {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  sortOrder: number;
  subscriberCount: number;
};

type RouteWithCount = {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  sortOrder: number;
  _count: { subscribers: number };
};

export type RouteServiceErrorCode =
  | "NOT_FOUND"
  | "HAS_SUBSCRIBERS"
  | "INVALID_ORDER";

export class RouteServiceError extends Error {
  constructor(readonly code: RouteServiceErrorCode) {
    super(code);
  }
}

export async function lockRoutesForMutation(tx: Prisma.TransactionClient) {
  await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM routes ORDER BY id FOR UPDATE
  `;
}

export async function createRouteInTransaction(
  tx: Prisma.TransactionClient,
  actorId: string,
  input: CreateRouteInput
): Promise<RouteView> {
  const maximum = await tx.route.aggregate({ _max: { sortOrder: true } });
  const sortOrder = (maximum._max.sortOrder ?? 0) + 1;

  const route = await tx.route.create({
    data: {
      name: input.name,
      description: input.description ?? null,
      sortOrder,
    },
    include: { _count: { select: { subscribers: true } } },
  });

  await writeRouteAudit(tx, actorId, route.id, "route.create", {
    sortOrder: route.sortOrder,
    active: route.active,
  });

  return toRouteView(route);
}

export async function updateRouteInTransaction(
  tx: Prisma.TransactionClient,
  actorId: string,
  input: UpdateRouteInput
): Promise<RouteView> {
  await requireRoute(tx, input.id);

  const data = {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.description !== undefined
      ? { description: input.description }
      : {}),
  };

  const route = await tx.route.update({
    where: { id: input.id },
    data,
    include: { _count: { select: { subscribers: true } } },
  });

  await writeRouteAudit(tx, actorId, route.id, "route.update", {
    updatedFields: Object.keys(data),
  });

  return toRouteView(route);
}

export async function setRouteActiveInTransaction(
  tx: Prisma.TransactionClient,
  actorId: string,
  id: string,
  active: boolean
): Promise<RouteView> {
  const current = await requireRoute(tx, id);
  if (current.active === active) {
    const unchanged = await tx.route.findUniqueOrThrow({
      where: { id },
      include: { _count: { select: { subscribers: true } } },
    });
    return toRouteView(unchanged);
  }

  const route = await tx.route.update({
    where: { id },
    data: { active },
    include: { _count: { select: { subscribers: true } } },
  });

  await writeRouteAudit(
    tx,
    actorId,
    route.id,
    active ? "route.activate" : "route.deactivate",
    { active }
  );

  return toRouteView(route);
}

export async function deleteRouteInTransaction(
  tx: Prisma.TransactionClient,
  actorId: string,
  id: string
): Promise<{ id: string }> {
  const route = await requireRoute(tx, id);
  const subscriberCount = await tx.subscriber.count({ where: { routeId: id } });
  if (subscriberCount > 0) {
    throw new RouteServiceError("HAS_SUBSCRIBERS");
  }

  await tx.route.delete({ where: { id } });
  await writeRouteAudit(tx, actorId, id, "route.delete", {
    sortOrder: route.sortOrder,
  });

  return { id };
}

export async function reorderRoutesInTransaction(
  tx: Prisma.TransactionClient,
  actorId: string,
  input: ReorderRoutesInput
): Promise<RouteView[]> {
  const currentRoutes = await tx.route.findMany({
    select: { id: true, sortOrder: true },
  });
  const currentIds = new Set(currentRoutes.map((route) => route.id));

  if (
    currentRoutes.length !== input.routeIds.length ||
    input.routeIds.some((id) => !currentIds.has(id))
  ) {
    throw new RouteServiceError("INVALID_ORDER");
  }

  const currentById = new Map(
    currentRoutes.map((route) => [route.id, route.sortOrder])
  );
  const maximumSortOrder = Math.max(
    0,
    ...currentRoutes.map((route) => route.sortOrder)
  );
  const temporarySortOrderStart = maximumSortOrder + 1;

  if (
    temporarySortOrderStart + currentRoutes.length > 2_147_483_647
  ) {
    throw new RouteServiceError("INVALID_ORDER");
  }

  for (const [index, id] of input.routeIds.entries()) {
    await tx.route.update({
      where: { id },
      data: { sortOrder: temporarySortOrderStart + index },
    });
  }

  for (const [index, id] of input.routeIds.entries()) {
    const sortOrder = index + 1;
    await tx.route.update({ where: { id }, data: { sortOrder } });
    if (currentById.get(id) !== sortOrder) {
      await writeRouteAudit(tx, actorId, id, "route.reorder", { sortOrder });
    }
  }

  const routes = await tx.route.findMany({
    include: { _count: { select: { subscribers: true } } },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });

  return routes.map(toRouteView);
}

export async function listRoutesWithCounts(
  client: Pick<Prisma.TransactionClient, "route">
): Promise<RouteView[]> {
  const routes = await client.route.findMany({
    include: { _count: { select: { subscribers: true } } },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });

  return routes.map(toRouteView);
}

async function requireRoute(tx: Prisma.TransactionClient, id: string) {
  const route = await tx.route.findUnique({
    where: { id },
    select: { id: true, active: true, sortOrder: true },
  });
  if (!route) throw new RouteServiceError("NOT_FOUND");
  return route;
}

async function writeRouteAudit(
  tx: Prisma.TransactionClient,
  actorId: string,
  routeId: string,
  action: string,
  details: Prisma.InputJsonObject
) {
  await tx.auditLog.create({
    data: {
      actorId,
      action,
      entity: "Route",
      entityId: routeId,
      details,
    },
  });
}

function toRouteView(route: RouteWithCount): RouteView {
  return {
    id: route.id,
    name: route.name,
    description: route.description,
    active: route.active,
    sortOrder: route.sortOrder,
    subscriberCount: route._count.subscribers,
  };
}