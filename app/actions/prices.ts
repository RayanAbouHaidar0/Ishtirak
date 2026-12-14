"use server";

import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { requirePermission } from "@/app/lib/auth/session";

const decimalSchema = z
  .string()
  .trim()
  .regex(/^\d+(?:\.\d{1,4})?$/, "Enter a valid non-negative decimal value.")
  .refine((value) => Number(value) <= 1_000_000_000, "Value is too large.");

const updatePricesSchema = z
  .object({
    tariffId: z.uuid(),
    kwhRate: decimalSchema,
    fixedFee: z
      .string()
      .trim()
      .regex(/^\d+(?:\.\d{1,2})?$/, "Enter a valid non-negative decimal value."),
    ampPrices: z.array(
      z.object({
        amperage: z.number().int().positive().max(1000),
        monthlyPrice: z
          .string()
          .trim()
          .regex(/^\d+(?:\.\d{1,2})?$/, "Enter a valid non-negative decimal value."),
      })
    ).refine(
      (items) => new Set(items.map((item) => item.amperage)).size === items.length,
      "Duplicate amperage values are not allowed."
    ),
  })
  .strict();

export type PriceListItem = {
  id: string;
  billingMonth: string;
  kwhRate: string;
  fixedFee: string;
  status: "DRAFT" | "LOCKED";
  ampPrices: Array<{ id: string; amperage: number; monthlyPrice: string }>;
};

export async function listPricesAction(): Promise<{
  success: boolean;
  tariffs?: PriceListItem[];
  error?: string;
}> {
  await requirePermission("tariffs:manage");

  try {
    const tariffs = await prisma.tariff.findMany({
      include: { ampPrices: { orderBy: { amperage: "asc" } } },
      orderBy: { billingMonth: "desc" },
    });

    return {
      success: true,
      tariffs: tariffs.map((tariff) => ({
        id: tariff.id,
        billingMonth: tariff.billingMonth.toISOString().slice(0, 10),
        kwhRate: tariff.kwhRate.toString(),
        fixedFee: tariff.fixedFee.toString(),
        status: tariff.status,
        ampPrices: tariff.ampPrices.map((price) => ({
          id: price.id,
          amperage: price.amperage,
          monthlyPrice: price.monthlyPrice.toString(),
        })),
      })),
    };
  } catch {
    return { success: false, error: "Could not load electricity prices." };
  }
}

export async function updatePricesAction(
  input: unknown
): Promise<{ success: true } | { success: false; error: string }> {
  const staff = await requirePermission("tariffs:manage");
  const parsed = updatePricesSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid price values." };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const tariff = await tx.tariff.findUnique({
        where: { id: parsed.data.tariffId },
        select: { id: true, kwhRate: true, fixedFee: true },
      });
      if (!tariff) throw new Error("TARIFF_NOT_FOUND");

      await tx.tariff.update({
        where: { id: tariff.id },
        data: {
          kwhRate: parsed.data.kwhRate,
          fixedFee: parsed.data.fixedFee,
        },
      });

      await tx.tariffAmpPrice.deleteMany({ where: { tariffId: tariff.id } });
      if (parsed.data.ampPrices.length > 0) {
        await tx.tariffAmpPrice.createMany({
          data: parsed.data.ampPrices.map((price) => ({
            tariffId: tariff.id,
            amperage: price.amperage,
            monthlyPrice: price.monthlyPrice,
          })),
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: staff.id,
          action: "tariff.update",
          entity: "Tariff",
          entityId: tariff.id,
          details: {
            previous: {
              kwhRate: tariff.kwhRate.toString(),
              fixedFee: tariff.fixedFee.toString(),
            },
            new: {
              kwhRate: parsed.data.kwhRate,
              fixedFee: parsed.data.fixedFee,
              amperageCount: parsed.data.ampPrices.length,
            },
          },
        },
      });
    }, { isolationLevel: "Serializable", maxWait: 5_000, timeout: 10_000 });

    return { success: true };
  } catch (error) {
    if (error instanceof Error && error.message === "TARIFF_NOT_FOUND") {
      return { success: false, error: "The selected tariff no longer exists." };
    }
    return { success: false, error: "Could not save price changes." };
  }
}
