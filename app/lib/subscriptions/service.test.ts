import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@/app/generated/prisma/client";
import { getSubscriptionPageOptions } from "./service";

describe("subscription page options", () => {
  it("only offers active fixed-amperage subscribers without an open subscription", async () => {
    const subscriber = {
      findMany: vi.fn(async () => []),
    };
    const tariff = {
      findFirst: vi.fn(async () => null),
    };
    const client = { subscriber, tariff } as unknown as Prisma.TransactionClient;

    await expect(getSubscriptionPageOptions(client)).resolves.toEqual({
      subscribers: [],
      amperagePrices: [],
      tariffMonth: null,
    });
    expect(subscriber.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        status: "ACTIVE",
        planType: "FIXED_AMPERE",
        subscriptions: { none: { status: { not: "TERMINATED" } } },
      },
    }));
  });
});
