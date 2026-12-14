import { cache } from "react";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/app/lib/prisma";
import { hasPermission, type Permission } from "./permissions";
import type { StaffUser } from "./credentials";

export const getCurrentStaff = cache(async (): Promise<StaffUser | null> => {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      active: true,
      sessionVersion: true,
    },
  });

  if (!user?.active) return null;
  if (
    typeof session.user.sessionVersion !== "number" ||
    session.user.sessionVersion !== user.sessionVersion
  ) {
    return null;
  }
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    sessionVersion: user.sessionVersion,
  };
});

export class AuthorizationError extends Error {
  constructor(readonly status: 401 | 403) {
    super(status === 401 ? "Unauthenticated" : "Forbidden");
  }
}

export async function requirePermission(permission: Permission) {
  const staff = await getCurrentStaff();
  if (!staff) throw new AuthorizationError(401);
  if (!hasPermission(staff.role, permission)) {
    throw new AuthorizationError(403);
  }
  return staff;
}

export async function authorizeApiRequest(permission: Permission) {
  try {
    return await requirePermission(permission);
  } catch (error) {
    if (!(error instanceof AuthorizationError)) throw error;

    return NextResponse.json(
      { error: error.status === 401 ? "Unauthorized" : "Forbidden" },
      { status: error.status }
    );
  }
}