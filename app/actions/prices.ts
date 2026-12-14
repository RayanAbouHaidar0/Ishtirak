"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { requirePermission } from "@/app/lib/auth/session";

const kwhRateSchema = z
  .string()
  .trim()
  .regex(/^(?:0|[1-9]\d{0,7})(?:\.\d{1,4})?$/, "Enter a non-negative kWh rate with up to 4 decimal places.");
const moneySchema = z
  .string()
  .trim()
  .regex(/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/, "Enter a non-negative price with up to 2 decimal places.");
const billingMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose a valid billing month.");
const ampPricesSchema = z.array(
  z.object({
    amperage: z.number().int().positive().max(1000),
    monthlyPrice: moneySchema,
  }).strict()
).min(1, "Add at least one amperage price.").refine(
  (items) => new Set(items.map((item) => item.amperage)).size === items.length,
  "Duplicate amperage values are not allowed."
);

const createTariffSchema = z.object({
  billingMonth: billingMonthSchema,
  kwhRate: kwhRateSchema,
  fixedFee: moneySchema,
  ampPrices: ampPricesSchema,
}).strict();

const updateDraftTariffSchema = createTariffSchema.extend({
  tariffId: z.uuid(),
});

const updatePricesSchema = z.object({
  tariffId: z.uuid(),
  kwhRate: kwhRateSchema,
  fixedFee: moneySchema,
  ampPrices: ampPricesSchema,
}).strict();

const tariffIdSchema = z.object({ tariffId: z.uuid() }).strict();

export type PriceListItem = {
  id: string;
  billingMonth: string;
  kwhRate: string;
  fixedFee: string;
  status: "DRAFT" | "LOCKED";
  billCount: number;
  ampPrices: Array<{ id: string; amperage: number; monthlyPrice: string }>;
};

export type PriceActionResult =
  | { success: true; message: string }
  | { success: false; error: string };

export async function listPricesAction(): Promise<{
  success: boolean;
  tariffs?: PriceListItem[];
  error?: string;
}> {
  await requirePermission("tariffs:manage");

  try {
    const tariffs = await prisma.tariff.findMany({
      include: {
        ampPrices: { orderBy: { amperage: "asc" } },
        _count: { select: { bills: true } },
      },
      orderBy: { billingMonth: "desc" },
    });

    return {
      success: true,
      tariffs: tariffs.map((tariff) => ({
        id: tariff.id,
        billingMonth: tariff.billingMonth.toISOString().slice(0, 7),
        kwhRate: tariff.kwhRate.toString(),
        fixedFee: tariff.fixedFee.toString(),
        status: tariff.status,
        billCount: tariff._count.bills,
        ampPrices: tariff.ampPrices.map((price) => ({
          id: price.id,
          amperage: price.amperage,
          monthlyPrice: price.monthlyPrice.toString(),
        })),
      })),
    };
  } catch {
    return { success: false, error: "Could not load electricity tariffs." };
  }
}

export async function createTariffAction(input: unknown): Promise<PriceActionResult> {
  const staff = await requirePermission("tariffs:manage");
  const parsed = createTariffSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid tariff values." };
  }

  const billingMonth = new Date(`${parsed.data.billingMonth}-01T00:00:00.000Z`);
  try {
    await prisma.$transaction(async (tx) => {
      const tariff = await tx.tariff.create({
        data: {
          billingMonth,
          kwhRate: parsed.data.kwhRate,
          fixedFee: parsed.data.fixedFee,
          status: "DRAFT",
          createdBy: staff.id,
          ampPrices: {
            create: parsed.data.ampPrices.map((price) => ({
              amperage: price.amperage,
              monthlyPrice: price.monthlyPrice,
            })),
          },
        },
        include: { ampPrices: true },
      });

      await tx.auditLog.create({
        data: {
          actorId: staff.id,
          action: "tariff.create",
          entity: "Tariff",
          entityId: tariff.id,
          details: {
            billingMonth: parsed.data.billingMonth,
            kwhRate: parsed.data.kwhRate,
            fixedFee: parsed.data.fixedFee,
            ampPrices: parsed.data.ampPrices.map((price) => ({
              amperage: price.amperage,
              monthlyPrice: price.monthlyPrice,
            })),
          },
        },
      });
    }, { isolationLevel: "Serializable", maxWait: 5_000, timeout: 10_000 });

    revalidatePath("/dashboard/prices");
    return { success: true, message: "Draft tariff created." };
  } catch (error) {
    if (getPrismaCode(error) === "P2002") {
      return { success: false, error: "A tariff already exists for that billing month." };
    }
    return { success: false, error: "Could not create the tariff." };
  }
}

export async function updateDraftTariffAction(input: unknown): Promise<PriceActionResult> {
  const staff = await requirePermission("tariffs:manage");
  const parsed = updateDraftTariffSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid tariff values." };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const tariff = await tx.tariff.findUnique({
        where: { id: parsed.data.tariffId },
        include: {
          ampPrices: { orderBy: { amperage: "asc" } },
          _count: { select: { bills: true } },
        },
      });
      if (!tariff) throw new Error("TARIFF_NOT_FOUND");
      if (tariff.status !== "DRAFT") throw new Error("TARIFF_LOCKED");
      if (tariff._count.bills > 0) throw new Error("TARIFF_IN_USE");

      await tx.tariff.update({
        where: { id: tariff.id },
        data: {
          billingMonth: new Date(`${parsed.data.billingMonth}-01T00:00:00.000Z`),
          kwhRate: parsed.data.kwhRate,
          fixedFee: parsed.data.fixedFee,
        },
      });

      await tx.tariffAmpPrice.deleteMany({ where: { tariffId: tariff.id } });
      await tx.tariffAmpPrice.createMany({
        data: parsed.data.ampPrices.map((price) => ({
          tariffId: tariff.id,
          amperage: price.amperage,
          monthlyPrice: price.monthlyPrice,
        })),
      });

      await tx.auditLog.create({
        data: {
          actorId: staff.id,
          action: "tariff.update",
          entity: "Tariff",
          entityId: tariff.id,
          details: {
            previous: {
              billingMonth: tariff.billingMonth.toISOString().slice(0, 7),
              kwhRate: tariff.kwhRate.toString(),
              fixedFee: tariff.fixedFee.toString(),
              ampPrices: tariff.ampPrices.map((price) => ({
                amperage: price.amperage,
                monthlyPrice: price.monthlyPrice.toString(),
              })),
            },
            new: parsed.data,
          },
        },
      });
    }, { isolationLevel: "Serializable", maxWait: 5_000, timeout: 10_000 });

    revalidatePath("/dashboard/prices");
    return { success: true, message: "Draft tariff updated." };
  } catch (error) {
    return { success: false, error: tariffFailure(error) };
  }
}

export async function updatePricesAction(input: unknown): Promise<PriceActionResult> {
  await requirePermission("tariffs:manage");
  const parsed = updatePricesSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid tariff values." };
  }

  const existing = await prisma.tariff.findUnique({
    where: { id: parsed.data.tariffId },
    select: { billingMonth: true },
  });
  if (!existing) return { success: false, error: "The selected tariff no longer exists." };

  return updateDraftTariffAction({
    tariffId: parsed.data.tariffId,
    billingMonth: existing.billingMonth.toISOString().slice(0, 7),
    kwhRate: parsed.data.kwhRate,
    fixedFee: parsed.data.fixedFee,
    ampPrices: parsed.data.ampPrices,
  });
}

export async function activateTariffAction(input: unknown): Promise<PriceActionResult> {
  const staff = await requirePermission("tariffs:manage");
  const parsed = tariffIdSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Invalid tariff identifier." };

  try {
    await prisma.$transaction(async (tx) => {
      const tariff = await tx.tariff.findUnique({
        where: { id: parsed.data.tariffId },
        include: {
          ampPrices: { select: { id: true } },
          _count: { select: { bills: true } },
        },
      });
      if (!tariff) throw new Error("TARIFF_NOT_FOUND");
      if (tariff.status !== "DRAFT") throw new Error("TARIFF_LOCKED");
      if (tariff.ampPrices.length === 0) throw new Error("TARIFF_MISSING_AMP_PRICES");

      await tx.tariff.update({
        where: { id: tariff.id },
        data: { status: "LOCKED" },
      });
      await tx.auditLog.create({
        data: {
          actorId: staff.id,
          action: "tariff.activate",
          entity: "Tariff",
          entityId: tariff.id,
          details: {
            billingMonth: tariff.billingMonth.toISOString().slice(0, 7),
            previousStatus: tariff.status,
            status: "LOCKED",
          },
        },
      });
    }, { isolationLevel: "Serializable", maxWait: 5_000, timeout: 10_000 });

    revalidatePath("/dashboard/prices");
    return { success: true, message: "Tariff locked for this billing month." };
  } catch (error) {
    return { success: false, error: tariffFailure(error) };
  }
}

function tariffFailure(error: unknown) {
  if (error instanceof Error) {
    if (error.message === "TARIFF_NOT_FOUND") return "The selected tariff no longer exists.";
    if (error.message === "TARIFF_LOCKED") return "Locked tariffs cannot be modified.";
    if (error.message === "TARIFF_IN_USE") return "Tariffs used by bills cannot be modified.";
    if (error.message === "TARIFF_MISSING_AMP_PRICES") return "Add at least one amperage price before activating this tariff.";
  }
  if (getPrismaCode(error) === "P2002") return "A tariff already exists for that billing month.";
  if (getPrismaCode(error) === "P2003") return "The tariff is referenced by existing records.";
  return "Could not save the tariff.";
}

function getPrismaCode(error: unknown) {
  if (typeof error === "object" && error !== null && "code" in error && typeof error.code === "string") {
    return error.code;
  }
  return undefined;
}
