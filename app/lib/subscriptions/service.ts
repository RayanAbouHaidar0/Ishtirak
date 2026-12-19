import type { Prisma } from "@/app/generated/prisma/client";
import type {
  ChangeSubscriptionAmperageInput,
  CreateSubscriptionInput,
  SubscriptionEventInput,
  SubscriptionListInput,
} from "./validation";

const PAGE_SIZE = 25;

export type SubscriptionStatus = "ACTIVE" | "SUSPENDED" | "TERMINATED";
export type SubscriptionEvent =
  | "CREATED"
  | "AMPERAGE_CHANGED"
  | "SUSPENDED"
  | "REACTIVATED"
  | "TERMINATED";

export type AmperagePriceOption = {
  id: string;
  amperage: number;
  monthlyPrice: string;
  tariffMonth: string;
};

export type SubscriptionSubscriberOption = {
  id: string;
  accountNumber: string;
  name: string;
  phone: string | null;
};

export type SubscriptionPageOptions = {
  subscribers: SubscriptionSubscriberOption[];
  amperagePrices: AmperagePriceOption[];
  tariffMonth: string | null;
};

export type SubscriptionListItem = {
  id: string;
  subscriberId: string;
  accountNumber: string;
  subscriberName: string;
  phone: string | null;
  routeName: string;
  amperage: number;
  monthlyPrice: string;
  tariffMonth: string;
  startDate: string;
  status: SubscriptionStatus;
};

export type SubscriptionPage = {
  items: SubscriptionListItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type SubscriptionHistoryItem = {
  id: string;
  event: SubscriptionEvent;
  effectiveDate: string;
  recordedAt: string;
  status: SubscriptionStatus;
  amperage: number;
  monthlyPrice: string;
  tariffMonth: string;
  actorName: string;
};

export type SubscriptionDetail = SubscriptionListItem & {
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  history: SubscriptionHistoryItem[];
};

export type SubscriptionServiceErrorCode =
  | "NOT_FOUND"
  | "SUBSCRIBER_NOT_FOUND"
  | "SUBSCRIBER_INACTIVE"
  | "SUBSCRIBER_PLAN_UNSUPPORTED"
  | "NO_LOCKED_TARIFF"
  | "AMPERAGE_UNAVAILABLE"
  | "OPEN_SUBSCRIPTION_EXISTS"
  | "INVALID_TRANSITION"
  | "UNCHANGED"
  | "EFFECTIVE_DATE_ORDER"
  | "FUTURE_EFFECTIVE_DATE";

export class SubscriptionServiceError extends Error {
  constructor(readonly code: SubscriptionServiceErrorCode) {
    super(code);
  }
}

export async function getSubscriptionPageOptions(
  client: Pick<Prisma.TransactionClient, "subscriber" | "tariff">
): Promise<SubscriptionPageOptions> {
  const [subscribers, tariff] = await Promise.all([
    client.subscriber.findMany({
      where: {
        status: "ACTIVE",
        planType: "FIXED_AMPERE",
        subscriptions: { none: { status: { not: "TERMINATED" } } },
      },
      select: { id: true, code: true, name: true, phone: true },
      orderBy: [{ name: "asc" }, { code: "asc" }],
    }),
    findLatestLockedTariff(client),
  ]);

  return {
    subscribers: subscribers.map((subscriber) => ({
      id: subscriber.id,
      accountNumber: subscriber.code,
      name: subscriber.name,
      phone: subscriber.phone,
    })),
    amperagePrices: tariff
      ? tariff.ampPrices.map((price) => ({
          id: price.id,
          amperage: price.amperage,
          monthlyPrice: price.monthlyPrice.toString(),
          tariffMonth: toDateString(tariff.billingMonth).slice(0, 7),
        }))
      : [],
    tariffMonth: tariff ? toDateString(tariff.billingMonth).slice(0, 7) : null,
  };
}

export async function getLatestAmperagePrices(
  client: Pick<Prisma.TransactionClient, "tariff">
): Promise<AmperagePriceOption[]> {
  const tariff = await findLatestLockedTariff(client);
  return tariff
    ? tariff.ampPrices.map((price) => ({
        id: price.id,
        amperage: price.amperage,
        monthlyPrice: price.monthlyPrice.toString(),
        tariffMonth: toDateString(tariff.billingMonth).slice(0, 7),
      }))
    : [];
}

async function findLatestLockedTariff(
  client: Pick<Prisma.TransactionClient, "tariff">
) {
  return client.tariff.findFirst({
    where: { status: "LOCKED" },
    select: {
      billingMonth: true,
      ampPrices: {
        select: { id: true, amperage: true, monthlyPrice: true },
        orderBy: { amperage: "asc" },
      },
    },
    orderBy: { billingMonth: "desc" },
  });
}

export async function listSubscriptions(
  client: Pick<Prisma.TransactionClient, "subscription">,
  filters: SubscriptionListInput
): Promise<SubscriptionPage> {
  const where: Prisma.SubscriptionWhereInput = {
    ...(filters.status !== "ALL" ? { status: filters.status } : {}),
    ...(filters.search
      ? {
          subscriber: {
            is: {
              OR: [
                { name: { contains: filters.search } },
                { phone: { contains: filters.search } },
              ],
            },
          },
        }
      : {}),
  };
  const totalCount = await client.subscription.count({ where });
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const page = Math.min(filters.page, totalPages);
  const records = await client.subscription.findMany({
    where,
    select: {
      id: true,
      subscriberId: true,
      status: true,
      amperage: true,
      monthlyPrice: true,
      startDate: true,
      subscriber: {
        select: {
          code: true,
          name: true,
          phone: true,
          route: { select: { name: true } },
        },
      },
      ampPrice: { select: { tariff: { select: { billingMonth: true } } } },
    },
    orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });

  return {
    items: records.map((subscription) => ({
      id: subscription.id,
      subscriberId: subscription.subscriberId,
      accountNumber: subscription.subscriber.code,
      subscriberName: subscription.subscriber.name,
      phone: subscription.subscriber.phone,
      routeName: subscription.subscriber.route.name,
      amperage: subscription.amperage,
      monthlyPrice: subscription.monthlyPrice.toString(),
      tariffMonth: toDateString(subscription.ampPrice.tariff.billingMonth).slice(0, 7),
      startDate: toDateString(subscription.startDate),
      status: subscription.status,
    })),
    totalCount,
    page,
    pageSize: PAGE_SIZE,
    totalPages,
  };
}

export async function getSubscription(
  client: Pick<Prisma.TransactionClient, "subscription">,
  id: string
): Promise<SubscriptionDetail | null> {
  const subscription = await client.subscription.findUnique({
    where: { id },
    select: {
      id: true,
      subscriberId: true,
      status: true,
      amperage: true,
      monthlyPrice: true,
      startDate: true,
      createdAt: true,
      updatedAt: true,
      subscriber: {
        select: {
          code: true,
          name: true,
          phone: true,
          route: { select: { name: true } },
        },
      },
      creator: { select: { name: true } },
      ampPrice: { select: { tariff: { select: { billingMonth: true } } } },
      history: {
        select: {
          id: true,
          event: true,
          effectiveAt: true,
          recordedAt: true,
          status: true,
          amperage: true,
          monthlyPrice: true,
          ampPrice: { select: { tariff: { select: { billingMonth: true } } } },
          actor: { select: { name: true } },
        },
        orderBy: [{ effectiveAt: "asc" }, { recordedAt: "asc" }, { id: "asc" }],
      },
    },
  });
  if (!subscription) return null;

  return {
    id: subscription.id,
    subscriberId: subscription.subscriberId,
    accountNumber: subscription.subscriber.code,
    subscriberName: subscription.subscriber.name,
    phone: subscription.subscriber.phone,
    routeName: subscription.subscriber.route.name,
    amperage: subscription.amperage,
    monthlyPrice: subscription.monthlyPrice.toString(),
    tariffMonth: toDateString(subscription.ampPrice.tariff.billingMonth).slice(0, 7),
    startDate: toDateString(subscription.startDate),
    status: subscription.status,
    createdByName: subscription.creator.name,
    createdAt: subscription.createdAt.toISOString(),
    updatedAt: subscription.updatedAt.toISOString(),
    history: subscription.history.map((item) => ({
      id: item.id,
      event: item.event,
      effectiveDate: toDateString(item.effectiveAt),
      recordedAt: item.recordedAt.toISOString(),
      status: item.status,
      amperage: item.amperage,
      monthlyPrice: item.monthlyPrice.toString(),
      tariffMonth: toDateString(item.ampPrice.tariff.billingMonth).slice(0, 7),
      actorName: item.actor.name,
    })),
  };
}

export async function createSubscriptionInTransaction(
  tx: Prisma.TransactionClient,
  actorId: string,
  input: CreateSubscriptionInput
) {
  const effectiveAt = parseEffectiveDate(input.effectiveDate);
  assertNotFuture(effectiveAt);
  await lockSubscriber(tx, input.subscriberId);

  const subscriber = await tx.subscriber.findUnique({
    where: { id: input.subscriberId },
    select: { id: true, planType: true, status: true },
  });
  if (!subscriber) throw new SubscriptionServiceError("SUBSCRIBER_NOT_FOUND");
  if (subscriber.status !== "ACTIVE") {
    throw new SubscriptionServiceError("SUBSCRIBER_INACTIVE");
  }
  if (subscriber.planType !== "FIXED_AMPERE") {
    throw new SubscriptionServiceError("SUBSCRIBER_PLAN_UNSUPPORTED");
  }

  await assertChronological(tx, subscriber.id, effectiveAt);
  const openSubscription = await tx.subscription.findUnique({
    where: { openSubscriberId: subscriber.id },
    select: { id: true },
  });
  if (openSubscription) throw new SubscriptionServiceError("OPEN_SUBSCRIPTION_EXISTS");

  const ampPrice = await getCurrentAmpPrice(tx, input.tariffAmpPriceId);
  const subscription = await tx.subscription.create({
    data: {
      subscriberId: subscriber.id,
      status: "ACTIVE",
      amperage: ampPrice.amperage,
      monthlyPrice: ampPrice.monthlyPrice,
      tariffAmpPriceId: ampPrice.id,
      startDate: effectiveAt,
      openSubscriberId: subscriber.id,
      createdBy: actorId,
      history: {
        create: {
          event: "CREATED",
          effectiveAt,
          status: "ACTIVE",
          amperage: ampPrice.amperage,
          monthlyPrice: ampPrice.monthlyPrice,
          tariffAmpPriceId: ampPrice.id,
          actorId,
        },
      },
    },
    select: { id: true, subscriberId: true },
  });
  await writeAudit(tx, actorId, subscription.id, "subscription.create", {
    subscriberId: subscription.subscriberId,
    effectiveDate: input.effectiveDate,
    amperage: ampPrice.amperage,
    monthlyPrice: ampPrice.monthlyPrice.toString(),
    tariffAmpPriceId: ampPrice.id,
  });
  return subscription;
}

export async function changeSubscriptionAmperageInTransaction(
  tx: Prisma.TransactionClient,
  actorId: string,
  input: ChangeSubscriptionAmperageInput
) {
  const effectiveAt = parseEffectiveDate(input.effectiveDate);
  assertNotFuture(effectiveAt);
  const current = await lockSubscription(tx, input.subscriptionId);
  if (current.status === "TERMINATED") {
    throw new SubscriptionServiceError("INVALID_TRANSITION");
  }
  await assertChronological(tx, current.subscriberId, effectiveAt);

  const ampPrice = await getCurrentAmpPrice(tx, input.tariffAmpPriceId);
  if (ampPrice.amperage === current.amperage) {
    throw new SubscriptionServiceError("UNCHANGED");
  }

  await tx.subscription.update({
    where: { id: current.id },
    data: {
      amperage: ampPrice.amperage,
      monthlyPrice: ampPrice.monthlyPrice,
      tariffAmpPriceId: ampPrice.id,
    },
  });
  await tx.subscriptionHistory.create({
    data: {
      subscriptionId: current.id,
      event: "AMPERAGE_CHANGED",
      effectiveAt,
      status: current.status,
      amperage: ampPrice.amperage,
      monthlyPrice: ampPrice.monthlyPrice,
      tariffAmpPriceId: ampPrice.id,
      actorId,
    },
  });
  await writeAudit(tx, actorId, current.id, "subscription.amperage_change", {
    previousAmperage: current.amperage,
    amperage: ampPrice.amperage,
    previousMonthlyPrice: current.monthlyPrice.toString(),
    monthlyPrice: ampPrice.monthlyPrice.toString(),
    tariffAmpPriceId: ampPrice.id,
    effectiveDate: input.effectiveDate,
  });
  return { id: current.id };
}

export async function changeSubscriptionStatusInTransaction(
  tx: Prisma.TransactionClient,
  actorId: string,
  input: SubscriptionEventInput
) {
  const effectiveAt = parseEffectiveDate(input.effectiveDate);
  assertNotFuture(effectiveAt);
  const current = await lockSubscription(tx, input.subscriptionId);
  await assertChronological(tx, current.subscriberId, effectiveAt);

  const next = getNextStatus(current.status, input.operation);
  const event: SubscriptionEvent =
    input.operation === "SUSPEND"
      ? "SUSPENDED"
      : input.operation === "REACTIVATE"
        ? "REACTIVATED"
        : "TERMINATED";
  await tx.subscription.update({
    where: { id: current.id },
    data: {
      status: next,
      ...(next === "TERMINATED" ? { openSubscriberId: null } : {}),
    },
  });
  await tx.subscriptionHistory.create({
    data: {
      subscriptionId: current.id,
      event,
      effectiveAt,
      status: next,
      amperage: current.amperage,
      monthlyPrice: current.monthlyPrice,
      tariffAmpPriceId: current.tariffAmpPriceId,
      actorId,
    },
  });
  await writeAudit(tx, actorId, current.id, `subscription.${input.operation.toLowerCase()}`, {
    previousStatus: current.status,
    status: next,
    effectiveDate: input.effectiveDate,
  });
  return { id: current.id, status: next };
}

async function getCurrentAmpPrice(
  tx: Prisma.TransactionClient,
  tariffAmpPriceId: string
) {
  const latestTariff = await tx.tariff.findFirst({
    where: { status: "LOCKED" },
    select: { id: true },
    orderBy: { billingMonth: "desc" },
  });
  if (!latestTariff) throw new SubscriptionServiceError("NO_LOCKED_TARIFF");

  const ampPrice = await tx.tariffAmpPrice.findUnique({
    where: { id: tariffAmpPriceId },
    select: { id: true, amperage: true, monthlyPrice: true, tariffId: true },
  });
  if (!ampPrice || ampPrice.tariffId !== latestTariff.id) {
    throw new SubscriptionServiceError("AMPERAGE_UNAVAILABLE");
  }
  return ampPrice;
}

async function lockSubscriber(tx: Prisma.TransactionClient, subscriberId: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM subscribers WHERE id = ${subscriberId} FOR UPDATE
  `;
  if (rows.length === 0) throw new SubscriptionServiceError("SUBSCRIBER_NOT_FOUND");
}

async function lockSubscription(tx: Prisma.TransactionClient, subscriptionId: string) {
  const exists = await tx.subscription.findUnique({
    where: { id: subscriptionId },
    select: { subscriberId: true },
  });
  if (!exists) throw new SubscriptionServiceError("NOT_FOUND");
  await lockSubscriber(tx, exists.subscriberId);
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM subscriptions WHERE id = ${subscriptionId} FOR UPDATE
  `;
  if (rows.length === 0) throw new SubscriptionServiceError("NOT_FOUND");

  const subscription = await tx.subscription.findUnique({
    where: { id: subscriptionId },
    select: {
      id: true,
      subscriberId: true,
      status: true,
      amperage: true,
      monthlyPrice: true,
      tariffAmpPriceId: true,
    },
  });
  if (!subscription) throw new SubscriptionServiceError("NOT_FOUND");
  return subscription;
}

async function assertChronological(
  tx: Prisma.TransactionClient,
  subscriberId: string,
  effectiveAt: Date
) {
  const latest = await tx.subscriptionHistory.findFirst({
    where: { subscription: { subscriberId } },
    select: { effectiveAt: true },
    orderBy: [{ effectiveAt: "desc" }, { recordedAt: "desc" }],
  });
  if (latest && effectiveAt.getTime() < latest.effectiveAt.getTime()) {
    throw new SubscriptionServiceError("EFFECTIVE_DATE_ORDER");
  }
}

function getNextStatus(
  current: SubscriptionStatus,
  operation: SubscriptionEventInput["operation"]
): SubscriptionStatus {
  if (operation === "SUSPEND" && current === "ACTIVE") return "SUSPENDED";
  if (operation === "REACTIVATE" && current === "SUSPENDED") return "ACTIVE";
  if (operation === "TERMINATE" && current !== "TERMINATED") return "TERMINATED";
  throw new SubscriptionServiceError("INVALID_TRANSITION");
}

function parseEffectiveDate(value: string) {
  const effectiveAt = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(effectiveAt.getTime()) || effectiveAt.toISOString().slice(0, 10) !== value) {
    throw new SubscriptionServiceError("FUTURE_EFFECTIVE_DATE");
  }
  return effectiveAt;
}

function assertNotFuture(effectiveAt: Date) {
  if (effectiveAt.getTime() > startOfTodayUtc().getTime()) {
    throw new SubscriptionServiceError("FUTURE_EFFECTIVE_DATE");
  }
}

function startOfTodayUtc() {
  return new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
}

function toDateString(value: Date) {
  return value.toISOString().slice(0, 10);
}

async function writeAudit(
  tx: Prisma.TransactionClient,
  actorId: string,
  subscriptionId: string,
  action: string,
  details: Prisma.InputJsonObject
) {
  await tx.auditLog.create({
    data: {
      actorId,
      action,
      entity: "Subscription",
      entityId: subscriptionId,
      details,
    },
  });
}
