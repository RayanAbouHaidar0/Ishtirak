"use server";

import { hash } from "bcryptjs";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { UserRole } from "@/app/generated/prisma/enums";
import { prisma } from "@/app/lib/prisma";
import { requirePermission } from "@/app/lib/auth/session";
import { newPasswordSchema } from "@/app/lib/auth/credentials";

const createStaffSchema = z.object({
  name: z.string().trim().min(2).max(255),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: newPasswordSchema,
  role: z.enum(UserRole),
});

export type CreateStaffState = { error?: string; success?: string } | undefined;
export type DeactivateStaffState =
  | { success: true; message: string }
  | { success: false; error: string };

export type StaffListItem = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
};

export async function listStaffAction(): Promise<{
  success: boolean;
  staff?: StaffListItem[];
  error?: string;
}> {
  await requirePermission("staff:manage");

  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        createdAt: true,
      },
      orderBy: [{ name: "asc" }, { createdAt: "desc" }],
    });

    return {
      success: true,
      staff: users.map((user) => ({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        active: user.active,
        createdAt: user.createdAt.toISOString(),
      })),
    };
  } catch {
    return { success: false, error: "Could not load staff accounts." };
  }
}

export async function deactivateStaffAction(
  input: unknown
): Promise<DeactivateStaffState> {
  const staff = await requirePermission("staff:manage");
  const parsed = z.object({ id: z.uuid() }).safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Invalid staff account." };
  }

  if (parsed.data.id === staff.id) {
    return {
      success: false,
      error: "You cannot deactivate your own account.",
    };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id: parsed.data.id },
        select: { id: true, active: true, role: true, sessionVersion: true },
      });
      if (!target) throw new Error("STAFF_NOT_FOUND");

      if (!target.active) return;

      await tx.user.update({
        where: { id: target.id },
        data: {
          active: false,
          sessionVersion: { increment: 1 },
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: staff.id,
          action: "staff.deactivate",
          entity: "User",
          entityId: target.id,
          details: {
            role: target.role,
            previousActive: true,
            active: false,
            sessionVersion: target.sessionVersion + 1,
          },
        },
      });
    }, { isolationLevel: "Serializable", maxWait: 5_000, timeout: 10_000 });

    revalidatePath("/dashboard/staff");
    revalidatePath("/dashboard");
    return { success: true, message: "Staff account deactivated." };
  } catch (error) {
    if (error instanceof Error && error.message === "STAFF_NOT_FOUND") {
      return { success: false, error: "Staff account was not found." };
    }
    return { success: false, error: "Could not deactivate the staff account." };
  }
}

export async function createStaffAction(
  _previousState: CreateStaffState,
  formData: FormData
): Promise<CreateStaffState> {
  await requirePermission("staff:manage");

  const parsed = createStaffSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    role: formData.get("role"),
  });

  if (!parsed.success) {
    return { error: "Check the account details and password requirements." };
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: parsed.data.email },
    select: { id: true },
  });
  if (existingUser) return { error: "That email address is already in use." };

  const passwordHash = await hash(parsed.data.password, 12);
  try {
    await prisma.user.create({
      data: {
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash,
        role: parsed.data.role,
        active: true,
      },
      select: { id: true },
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return { error: "That email address is already in use." };
    }
    return { error: "Could not create the account. Verify the email and try again." };
  }

  revalidatePath("/dashboard/staff");
  revalidatePath("/dashboard");
  return { success: "Staff account created." };
}