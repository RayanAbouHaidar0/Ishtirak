import { randomUUID } from "node:crypto";
import type { Prisma } from "@/app/generated/prisma/client";
import type { CreateReadingInput, ReadingListInput } from "./validation";

const PAGE_SIZE = 25;

export type ReadingListItem = {
  id: string;
  subscriberId: string;
  accountNumber: string;
  subscriberName: string;
  phone: string | null;
  routeId: string;
  routeName: string;
  billingMonth: string;
  readingDate: string;
  previousReading: number;
  currentReading: number;
  consumptionKwh: number;
  status: "OK" | "FLAGGED" | "APPROVED";
};

export type ReadingPage = {
  items: ReadingListItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type ReadingRouteOption = { id: string; name: string };
export type ReadingSubscriberOption = {
  id: string;
  accountNumber: string;
  name: string;
  routeName: string;
};
export type ReadingPageOptions = {
  routes: ReadingRouteOption[];
  subscribers: ReadingSubscriberOption[];
};

export type ReadingDetail = ReadingListItem & {
  notes: string | null;
  enteredByName: string;
  recordedAt: string;
};

export type ReadingServiceErrorCode =
  | "SUBSCRIBER_NOT_FOUND"
  | "SUBSCRIBER_NOT_ELIGIBLE"
  | "DUPLICATE_READING";

export class ReadingServiceError extends Error {
  constructor(readonly code: ReadingServiceErrorCode) {
    super(code);
  }
}

type ReadingWithRelations = Prisma.ReadingGetPayload<{
  select: {
    id: true;
    subscriberId: true;
    billingMonth: true;
    enteredAt: true;
    previousReading: true;
    currentReading: true;
    consumptionKwh: true;
    notes: true;
    status: true;
    syncedAt: true;
    subscriber: {
      select: {
        code: true;
        name: true;
        phone: true;
        routeId: true;
        route: { select: { name: true } };
      };
    };
    reader: { select: { name: true } };
  };
}>;

const readingSelect = {
  id: true,
  subscriberId: true,
  billingMonth: true,
  enteredAt: true,
  previousReading: true,
  currentReading: true,
  consumptionKwh: true,
  notes: true,
  status: true,
  syncedAt: true,
  subscriber: {
    select: {
      code: true,
      name: true,
      phone: true,
      routeId: true,
      route: { select: { name: true } },
    },
  },
  reader: { select: { name: true } },
} satisfies Prisma.ReadingSelect;

export async function getReadingPageOptions(
  client: Pick<Prisma.TransactionClient, "route" | "subscriber">
): Promise<ReadingPageOptions> {
  const [routes, subscribers] = await Promise.all([
    client.route.findMany({
      select: { id: true, name: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    client.subscriber.findMany({
      where: { status: "ACTIVE", planType: "METERED" },
      select: {
        id: true,
        code: true,
        name: true,
        route: { select: { name: true } },
      },
      orderBy: [{ name: "asc" }, { code: "asc" }],
    }),
  ]);
  return {
    routes,
    subscribers: subscribers.map((subscriber) => ({
      id: subscriber.id,
      accountNumber: subscriber.code,
      name: subscriber.name,
      routeName: subscriber.route.name,
    })),
  };
}

export async function listReadings(
  client: Pick<Prisma.TransactionClient, "reading">,
  filters: ReadingListInput
): Promise<ReadingPage> {
  const billingMonth = filters.billingMonth
    ? parseBillingMonth(filters.billingMonth)
    : null;
  const where: Prisma.ReadingWhereInput = {
    ...(billingMonth ? { billingMonth } : {}),
    ...(filters.routeId ? { subscriber: { is: { routeId: filters.routeId } } } : {}),
    ...(filters.search
      ? {
          subscriber: {
            is: {
              ...(filters.routeId ? { routeId: filters.routeId } : {}),
              OR: [
                { code: { contains: filters.search } },
                { name: { contains: filters.search } },
                { phone: { contains: filters.search } },
              ],
            },
          },
        }
      : {}),
  };
  const totalCount = await client.reading.count({ where });
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const page = Math.min(filters.page, totalPages);
  const readings = await client.reading.findMany({
    where,
    select: readingSelect,
    orderBy: [{ billingMonth: "desc" }, { enteredAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });
  return {
    items: readings.map(toReadingListItem),
    totalCount,
    page,
    pageSize: PAGE_SIZE,
    totalPages,
  };
}

export async function getReading(
  client: Pick<Prisma.TransactionClient, "reading">,
  id: string
): Promise<ReadingDetail | null> {
  const reading = await client.reading.findUnique({
    where: { id },
    select: readingSelect,
  });
  return reading ? toReadingDetail(reading) : null;
}

export async function createReadingInTransaction(
  tx: Prisma.TransactionClient,
  actorId: string,
  input: CreateReadingInput
): Promise<ReadingDetail> {
  const subscriberRows = await tx.$queryRaw<Array<{
    id: string;
    status: string;
    plan_type: string;
  }>>`
    SELECT id, status, plan_type
    FROM subscribers
    WHERE id = ${input.subscriberId}
    FOR UPDATE
  `;
  const subscriber = subscriberRows[0];
  if (!subscriber) throw new ReadingServiceError("SUBSCRIBER_NOT_FOUND");
  if (subscriber.status !== "ACTIVE" || subscriber.plan_type !== "METERED") {
    throw new ReadingServiceError("SUBSCRIBER_NOT_ELIGIBLE");
  }

  const billingMonth = parseBillingMonth(input.billingMonth);
  const existing = await tx.reading.findUnique({
    where: {
      subscriberId_billingMonth: {
        subscriberId: input.subscriberId,
        billingMonth,
      },
    },
    select: { id: true },
  });
  if (existing) throw new ReadingServiceError("DUPLICATE_READING");

  const reading = await tx.reading.create({
    data: {
      clientUuid: randomUUID(),
      subscriberId: input.subscriberId,
      billingMonth,
      previousReading: input.previousReading,
      currentReading: input.currentReading,
      consumptionKwh: input.currentReading - input.previousReading,
      notes: input.notes,
      status: "OK",
      enteredBy: actorId,
      enteredAt: parseReadingDate(input.readingDate),
    },
    select: readingSelect,
  });
  return toReadingDetail(reading);
}

function toReadingListItem(reading: ReadingWithRelations): ReadingListItem {
  return {
    id: reading.id,
    subscriberId: reading.subscriberId,
    accountNumber: reading.subscriber.code,
    subscriberName: reading.subscriber.name,
    phone: reading.subscriber.phone,
    routeId: reading.subscriber.routeId,
    routeName: reading.subscriber.route.name,
    billingMonth: toDateString(reading.billingMonth),
    readingDate: toDateString(reading.enteredAt),
    previousReading: reading.previousReading,
    currentReading: reading.currentReading,
    consumptionKwh: reading.consumptionKwh,
    status: reading.status,
  };
}

function toReadingDetail(reading: ReadingWithRelations): ReadingDetail {
  return {
    ...toReadingListItem(reading),
    notes: reading.notes,
    enteredByName: reading.reader.name,
    recordedAt: reading.syncedAt.toISOString(),
  };
}

function parseBillingMonth(value: string) {
  const date = new Date(`${value}-01T00:00:00.000Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 7) !== value
  ) {
    throw new Error("Invalid billing month reached reading service.");
  }
  return date;
}

function parseReadingDate(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new Error("Invalid reading date reached reading service.");
  }
  return date;
}

function toDateString(value: Date) {
  return value.toISOString().slice(0, 10);
}
