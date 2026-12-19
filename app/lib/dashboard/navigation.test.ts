import { describe, expect, it } from "vitest";
import { UserRole } from "@/app/generated/prisma/enums";
import { getDashboardNavigation } from "./navigation";

describe("dashboard navigation", () => {
  it.each([
    {
      role: UserRole.OPERATOR,
      hrefs: [
        "/dashboard",
        "/dashboard/subscribers",
        "/dashboard/subscriptions",
        "/dashboard/readings",
        "/dashboard/billing",
        "/dashboard/payments",
        "/dashboard/routes",
        "/dashboard/staff/create",
        "/dashboard/staff",
        "/dashboard/prices",
      ],
    },
    {
      role: UserRole.OFFICE,
      hrefs: [
        "/dashboard",
        "/dashboard/subscribers",
        "/dashboard/subscriptions",
        "/dashboard/readings",
      ],
    },
    { role: UserRole.READER, hrefs: ["/dashboard/readings"] },
    { role: UserRole.COLLECTOR, hrefs: ["/dashboard/payments"] },
  ])("shows only existing permitted pages for $role", ({ role, hrefs }) => {
    expect(getDashboardNavigation(role).map((item) => item.href)).toEqual(hrefs);
  });
});
