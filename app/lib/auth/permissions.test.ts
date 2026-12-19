import { describe, expect, it } from "vitest";
import { UserRole } from "@/app/generated/prisma/enums";
import { getDashboardNavigation } from "@/app/lib/dashboard/navigation";
import { hasPermission } from "./permissions";

describe("role permissions", () => {
  it("grants the operator full administrative permissions", () => {
    expect(hasPermission(UserRole.OPERATOR, "staff:manage")).toBe(true);
    expect(hasPermission(UserRole.OPERATOR, "routes:manage")).toBe(true);
    expect(hasPermission(UserRole.OPERATOR, "payments:delete")).toBe(true);
    expect(hasPermission(UserRole.OPERATOR, "system:health")).toBe(true);
  });

  it("restricts route management to operators", () => {
    expect(hasPermission(UserRole.OFFICE, "routes:manage")).toBe(false);
    expect(hasPermission(UserRole.READER, "routes:manage")).toBe(false);
    expect(hasPermission(UserRole.COLLECTOR, "routes:manage")).toBe(false);
  });

  it("limits readers to reading work", () => {
    expect(hasPermission(UserRole.READER, "readings:create")).toBe(true);
    expect(hasPermission(UserRole.READER, "dashboard:view")).toBe(false);
    expect(hasPermission(UserRole.READER, "payments:create")).toBe(false);
    expect(getDashboardNavigation(UserRole.READER)).toContainEqual(
      expect.objectContaining({ href: "/dashboard/readings" })
    );
    expect(getDashboardNavigation(UserRole.READER)).not.toContainEqual(
      expect.objectContaining({ href: "/dashboard/subscriptions" })
    );
  });

  it("lets collectors record payments and issue receipts only", () => {
    expect(hasPermission(UserRole.COLLECTOR, "payments:create")).toBe(true);
    expect(hasPermission(UserRole.COLLECTOR, "receipts:issue")).toBe(true);
    expect(hasPermission(UserRole.COLLECTOR, "payments:edit")).toBe(false);
    expect(hasPermission(UserRole.COLLECTOR, "payments:delete")).toBe(false);
  });
});