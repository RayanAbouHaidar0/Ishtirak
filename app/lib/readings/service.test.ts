import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { Prisma } from "@/app/generated/prisma/client";
import {
  createReadingInTransaction,
  getReading,
  getReadingPageOptions,
  listReadings,
} from "./service";

const subscriberId = "f1e2d3c4-b5a6-4789-8abc-def012345678";
const readingId = "a1b2c3d4-e5f6-4789-8abc-def012345678";
const routeId = "b1c2d3e4-f5a6-4789-8abc-def012345678";
const actorId = "c1d2e3f4-a5b6-4789-8abc-def012345678";
const recordedAt = new Date("2026-12-19T10:20:30.000Z");
const validInput = {
  subscriberId,
  billingMonth: "2026-12",
  readingDate: "2026-12-19",
  previousReading: 125,
  currentReading: 150,
  notes: "Meter checked",
};

function makeReading(overrides: Record<string, unknown> = {}) {
  return {
    id: readingId,
    subscriberId,
    billingMonth: new Date("2026-12-01T00:00:00.000Z"),
    enteredAt: new Date("2026-12-19T00:00:00.000Z"),
    previousReading: 125,
    currentReading: 150,
    consumptionKwh: 25,
    notes: "Meter checked",
    status: "OK",
    syncedAt: recordedAt,
    subscriber: {
      code: "AC-100",
      name: "Subscriber Example",
      phone: "+961 70 123 456",
      routeId,
      route: { name: "North" },
    },
    reader: { name: "Reader User" },
    ...overrides,
  };
}

function makeTransaction() {
  const reading = {
    count: vi.fn(async () => 0),
    findMany: vi.fn(async () => []),
    findUnique: vi.fn(async () => null),
    create: vi.fn(async () => makeReading()),
  };
  const transaction = {
    $queryRaw: vi.fn(async () => [{
      id: subscriberId,
      status: "ACTIVE",
      plan_type: "METERED",
    }]),
    route: {
      findMany: vi.fn(async () => [{ id: routeId, name: "North" }]),
    },
    subscriber: {
      findMany: vi.fn(async () => [{
        id: subscriberId,
        code: "AC-100",
        name: "Subscriber Example",
        route: { name: "North" },
      }]),
    },
    reading,
  } as unknown as Prisma.TransactionClient;
  return { transaction, reading };
}

describe("reading services", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates an immutable reading, calculates consumption on the server, and records the actor", async () => {
    const fake = makeTransaction();

    const result = await createReadingInTransaction(
      fake.transaction,
      actorId,
      validInput
    );

    expect(fake.transaction.$queryRaw).toHaveBeenCalledOnce();
    expect(fake.reading.findUnique).toHaveBeenCalledWith({
      where: {
        subscriberId_billingMonth: {
          subscriberId,
          billingMonth: new Date("2026-12-01T00:00:00.000Z"),
        },
      },
      select: { id: true },
    });
    expect(fake.reading.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        subscriberId,
        previousReading: 125,
        currentReading: 150,
        consumptionKwh: 25,
        enteredBy: actorId,
        enteredAt: new Date("2026-12-19T00:00:00.000Z"),
        notes: "Meter checked",
      }),
    }));
    expect(result).toMatchObject({
      id: readingId,
      billingMonth: "2026-12-01",
      readingDate: "2026-12-19",
      consumptionKwh: 25,
      enteredByName: "Reader User",
    });
  });

  it.each([
    [{ id: subscriberId, status: "INACTIVE", plan_type: "METERED" }, "SUBSCRIBER_NOT_ELIGIBLE"],
    [{ id: subscriberId, status: "ACTIVE", plan_type: "FIXED_AMPERE" }, "SUBSCRIBER_NOT_ELIGIBLE"],
    [null, "SUBSCRIBER_NOT_FOUND"],
  ] as const)("rejects an ineligible or missing subscriber", async (row, code) => {
    const fake = makeTransaction();
    (fake.transaction.$queryRaw as unknown as Mock).mockResolvedValue(row ? [row] : []);

    await expect(
      createReadingInTransaction(fake.transaction, actorId, validInput)
    ).rejects.toMatchObject({ code });
    expect(fake.reading.create).not.toHaveBeenCalled();
  });

  it("does not overwrite a reading that already exists for the billing period", async () => {
    const fake = makeTransaction();
    (fake.reading.findUnique as Mock).mockResolvedValue({ id: readingId });

    await expect(
      createReadingInTransaction(fake.transaction, actorId, validInput)
    ).rejects.toMatchObject({ code: "DUPLICATE_READING" });
    expect(fake.reading.create).not.toHaveBeenCalled();
  });

  it("searches by subscriber and filters by route and billing month", async () => {
    const fake = makeTransaction();
    (fake.reading.count as Mock).mockResolvedValue(1);
    (fake.reading.findMany as Mock).mockResolvedValue([makeReading()]);

    const result = await listReadings(fake.transaction, {
      search: "AC-100",
      routeId,
      billingMonth: "2026-12",
      page: 1,
    });

    expect(fake.reading.count).toHaveBeenCalledWith({
      where: {
        billingMonth: new Date("2026-12-01T00:00:00.000Z"),
        subscriber: {
          is: {
            routeId,
            OR: [
              { code: { contains: "AC-100" } },
              { name: { contains: "AC-100" } },
              { phone: { contains: "AC-100" } },
            ],
          },
        },
      },
    });
    expect(result.items[0]).toMatchObject({
      accountNumber: "AC-100",
      routeName: "North",
      consumptionKwh: 25,
    });
  });

  it("returns empty pages without querying nonexistent rows", async () => {
    const fake = makeTransaction();
    await expect(listReadings(fake.transaction, {
      search: "",
      routeId: null,
      billingMonth: null,
      page: 1,
    })).resolves.toMatchObject({ items: [], totalCount: 0, totalPages: 1 });
  });

  it("provides routes and only active metered subscriber choices", async () => {
    const fake = makeTransaction();
    const options = await getReadingPageOptions(fake.transaction);

    expect(fake.transaction.subscriber.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: "ACTIVE", planType: "METERED" },
    }));
    expect(options).toEqual({
      routes: [{ id: routeId, name: "North" }],
      subscribers: [{
        id: subscriberId,
        accountNumber: "AC-100",
        name: "Subscriber Example",
        routeName: "North",
      }],
    });
  });

  it("loads immutable reading details with the person who recorded it", async () => {
    const fake = makeTransaction();
    (fake.reading.findUnique as Mock).mockResolvedValue(makeReading());

    const result = await getReading(fake.transaction, readingId);

    expect(result).toMatchObject({
      id: readingId,
      notes: "Meter checked",
      enteredByName: "Reader User",
      recordedAt: recordedAt.toISOString(),
    });
  });
});
