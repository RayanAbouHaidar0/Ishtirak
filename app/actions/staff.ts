"use server";

import { hash } from "bcryptjs";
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
  } catch {
    return { error: "Could not create the account. Verify the email and try again." };
  }

  return { success: "Staff account created." };
}