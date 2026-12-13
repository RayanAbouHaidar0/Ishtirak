import { UserRole } from "@/app/generated/prisma/enums";

export type Permission =
  | "dashboard:view"
  | "staff:manage"
  | "subscribers:manage"
  | "routes:manage"
  | "readings:view"
  | "readings:create"
  | "readings:manage"
  | "tariffs:manage"
  | "bills:manage"
  | "payments:create"
  | "payments:edit"
  | "payments:delete"
  | "receipts:issue"
  | "system:health";

const rolePermissions: Record<UserRole, ReadonlySet<Permission>> = {
  [UserRole.OPERATOR]: new Set([
    "dashboard:view",
    "staff:manage",
    "subscribers:manage",
    "routes:manage",
    "readings:view",
    "readings:create",
    "readings:manage",
    "tariffs:manage",
    "bills:manage",
    "payments:create",
    "payments:edit",
    "payments:delete",
    "receipts:issue",
    "system:health",
  ]),
  [UserRole.OFFICE]: new Set([
    "dashboard:view",
    "subscribers:manage",
    "readings:view",
    "readings:manage",
  ]),
  [UserRole.READER]: new Set(["readings:view", "readings:create"]),
  [UserRole.COLLECTOR]: new Set(["payments:create", "receipts:issue"]),
};

export function hasPermission(role: UserRole, permission: Permission) {
  return rolePermissions[role].has(permission);
}