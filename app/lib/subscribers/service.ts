import type { Prisma } from "@/app/generated/prisma/client";
import type {
  CreateSubscriberInput,
  SubscriberListInput,
  UpdateSubscriberInput,
} from "./validation";

const PAGE_SIZE = 25;
const MAX_ROUTE_POSITION = 2_147_483_647;

export type SubscriberView = {
  id: string;
  accountNumber: string;
  name: string;
  phone: string | null;
  address: string | null;
  notes: string | null;
  routeId: string;
  routeName: string;
  routeActive: boolean;
  planType: "METERED" | "FIXED_AMPERE";
  amperage: number | null;
  status: "ACTIVE" | "INACTIVE";
  createdAt: string;
  updatedAt: string;
};

export type SubscriberListItem = Pick<
  SubscriberView,
  | "id"
  | "accountNumber"
  | "name"
  | "phone"
  | "address"
  | "routeId"
  | "routeName"
  | "routeActive"
  | "status"
>;

export type SubscriberStatusView = Pick<SubscriberView, "id" | "status">;

export type SubscriberRouteOption = {
  id: string;
  name: string;
  active: boolean;
};

export type SubscriberPage = {
  items: SubscriberListItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

type SubscriberWithRoute = Prisma.SubscriberGetPayload<{
  include: {
    route: { select: { id: true; name: true; active: true } };
  };
}>;

type SubscriberListRecord = Prisma.SubscriberGetPayload<{
  select: {
    id: true;
    code: true;
    name: true;
    phone: true;
    address: true;
    routeId: true;
    status: true;
    route: { select: { id: true; name: true; active: true } };
  };
}>;

export type SubscriberServiceErrorCode =
  | "NOT_FOUND"
  | "ROUTE_NOT_FOUND"
  | "UNCHANGED"
  | "CONCURRENT_CHANGE"
  | "ROUTE_POSITION_EXHAUSTED";

export class SubscriberServiceError extends Error {
  constructor(readonly code: SubscriberServiceErrorCode) {
    super(code);
  }
}

export async function listSubscribers(
  client: Pick<Prisma.TransactionClient, "subscriber">,
  filters: SubscriberListInput
): Promise<SubscriberPage> {
  const where: Prisma.SubscriberWhereInput = {
    ...(filters.routeId ? { routeId: filters.routeId } : {}),
    ...(filters.status !== "ALL" ? { status: filters.status } : {}),
    ...(filters.search
      ? {
          OR: [
            { code: { contains: filters.search } },
            { name: { contains: filters.search } },
            { phone: { contains: filters.search } },
          ],
        }
      : {}),
  };
  const totalCount = await client.subscriber.count({ where });
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const page = Math.min(filters.page, totalPages);
  const records = await client.subscriber.findMany({
    where,
    select: {
      id: true,
      code: true,
      name: true,
      phone: true,
      address: true,
      routeId: true,
      status: true,
      route: { select: { id: true, name: true, active: true } },
    },
    orderBy: [{ name: "asc" }, { code: "asc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });

  return {
    items: records.map(toSubscriberListItem),
    totalCount,
    page,
    pageSize: PAGE_SIZE,
    totalPages,
  };
}

export async function listSubscriberRoutes(
  client: Pick<Prisma.TransactionClient, "route">
): Promise<SubscriberRouteOption[]> {
  return client.route.findMany({
    select: { id: true, name: true, active: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}

export async function getSubscriber(
  client: Pick<Prisma.TransactionClient, "subscriber">,
  id: string
): Promise<SubscriberView | null> {
  const subscriber = await client.subscriber.findUnique({
    where: { id },
    include: {
      route: { select: { id: true, name: true, active: true } },
    },
  });
  return subscriber ? toSubscriberView(subscriber) : null;
}

export async function createSubscriberInTransaction(
  tx: Prisma.TransactionClient,
  actorId: string,
  input: CreateSubscriberInput
): Promise<SubscriberView> {
  const routePosition = await nextRoutePosition(tx, input.routeId);
  const subscriber = await tx.subscriber.create({
    data: {
      code: input.accountNumber,
      name: input.name,
      phone: input.phone,
      address: input.address,
      notes: input.notes,
      routeId: input.routeId,
      routePosition,
      planType: input.planType,
      amperage: input.amperage,
      status: "ACTIVE",
    },
    include: {
      route: { select: { id: true, name: true, active: true } },
    },
  });

  await writeSubscriberAudit(tx, actorId, subscriber.id, "subscriber.create", {
    routeId: subscriber.routeId,
    planType: subscriber.planType,
  });
  return toSubscriberView(subscriber);
}

export async function updateSubscriberInTransaction(
  tx: Prisma.TransactionClient,
  actorId: string,
  input: UpdateSubscriberInput
): Promise<SubscriberView> {
  const lockedSubscribers = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM subscribers WHERE id = ${input.id} FOR UPDATE
  `;
  if (lockedSubscribers.length === 0) {
    throw new SubscriberServiceError("NOT_FOUND");
  }

  const current = await tx.subscriber.findUnique({
    where: { id: input.id },
    select: { id: true, routeId: true, updatedAt: true },
  });
  if (!current) throw new SubscriberServiceError("NOT_FOUND");
  if (current.updatedAt.toISOString() !== input.expectedUpdatedAt) {
    throw new SubscriberServiceError("CONCURRENT_CHANGE");
  }

  const routePosition =
    current.routeId === input.routeId
      ? undefined
      : await nextRoutePosition(tx, input.routeId);
  const updated = await tx.subscriber.update({
    where: { id: input.id },
    data: {
      code: input.accountNumber,
      name: input.name,
      phone: input.phone,
      address: input.address,
      notes: input.notes,
      routeId: input.routeId,
      ...(routePosition === undefined ? {} : { routePosition }),
      planType: input.planType,
      amperage: input.amperage,
    },
    include: {
      route: { select: { id: true, name: true, active: true } },
    },
  });

  await writeSubscriberAudit(tx, actorId, updated.id, "subscriber.update", {
    updatedFields: [
      "accountNumber",
      "name",
      "phone",
      "address",
      "notes",
      "routeId",
      "planType",
      "amperage",
    ],
    ...(current.routeId === input.routeId
      ? {}
      : { previousRouteId: current.routeId, routeId: input.routeId }),
  });
  return toSubscriberView(updated);
}

export async function setSubscriberActiveInTransaction(
  tx: Prisma.TransactionClient,
  actorId: string,
  id: string,
  active: boolean
): Promise<SubscriberStatusView> {
  const current = await tx.subscriber.findUnique({
    where: { id },
    select: { id: true, status: true },
  });
  if (!current) throw new SubscriberServiceError("NOT_FOUND");
  if ((current.status === "ACTIVE") === active) {
    throw new SubscriberServiceError("UNCHANGED");
  }

  const updated = await tx.subscriber.update({
    where: { id },
    data: { status: active ? "ACTIVE" : "INACTIVE" },
    select: { id: true, status: true },
  });

  await writeSubscriberAudit(
    tx,
    actorId,
    updated.id,
    active ? "subscriber.activate" : "subscriber.deactivate",
    { previousStatus: current.status, status: updated.status }
  );
  return { id: updated.id, status: updated.status };
}

async function nextRoutePosition(tx: Prisma.TransactionClient, routeId: string) {
  const routes = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM routes WHERE id = ${routeId} FOR UPDATE
  `;
  if (routes.length === 0) throw new SubscriberServiceError("ROUTE_NOT_FOUND");

  const maximum = await tx.subscriber.aggregate({
    where: { routeId },
    _max: { routePosition: true },
  });
  const next = (maximum._max.routePosition ?? 0) + 1;
  if (next > MAX_ROUTE_POSITION) {
    throw new SubscriberServiceError("ROUTE_POSITION_EXHAUSTED");
  }
  return next;
}

async function writeSubscriberAudit(
  tx: Prisma.TransactionClient,
  actorId: string,
  subscriberId: string,
  action: string,
  details: Prisma.InputJsonObject
) {
  await tx.auditLog.create({
    data: {
      actorId,
      action,
      entity: "Subscriber",
      entityId: subscriberId,
      details,
    },
  });
}

function toSubscriberView(subscriber: SubscriberWithRoute): SubscriberView {
  return {
    id: subscriber.id,
    accountNumber: subscriber.code,
    name: subscriber.name,
    phone: subscriber.phone,
    address: subscriber.address,
    notes: subscriber.notes,
    routeId: subscriber.route.id,
    routeName: subscriber.route.name,
    routeActive: subscriber.route.active,
    planType: subscriber.planType,
    amperage: subscriber.amperage,
    status: subscriber.status,
    createdAt: subscriber.createdAt.toISOString(),
    updatedAt: subscriber.updatedAt.toISOString(),
  };
}

function toSubscriberListItem(
  subscriber: SubscriberListRecord
): SubscriberListItem {
  return {
    id: subscriber.id,
    accountNumber: subscriber.code,
    name: subscriber.name,
    phone: subscriber.phone,
    address: subscriber.address,
    routeId: subscriber.route.id,
    routeName: subscriber.route.name,
    routeActive: subscriber.route.active,
    status: subscriber.status,
  };
}
