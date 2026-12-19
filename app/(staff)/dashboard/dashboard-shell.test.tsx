import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { UserRole } from "@/app/generated/prisma/enums";
import { getDashboardNavigation } from "@/app/lib/dashboard/navigation";
import { DashboardShell } from "./dashboard-shell";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/readings",
}));

vi.mock("@/app/actions/auth", () => ({
  logoutAction: vi.fn(),
}));

describe("DashboardShell navigation hydration", () => {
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
  ])("renders the same server-provided menu for $role", ({ role, hrefs }) => {
    const navigationItems = getDashboardNavigation(role);
    const tree = DashboardShell({
      children: <p>Page content</p>,
      navigationItems,
      staffName: "Staff User",
      staffRole: role,
    });

    const renderedMenus = findElements(tree, "nav").map((nav) =>
      findElements(nav, "a").map(getHref)
    );
    expect(renderedMenus).toEqual([hrefs, hrefs]);
  });
});

function findElements(node: ReactNode, tag: string): ReactElement[] {
  if (!isValidElement(node)) return [];
  const element = node as ReactElement<{ children?: ReactNode; href?: string }>;
  const ownMatch = element.type === tag ? [element] : [];
  return [
    ...ownMatch,
    ...toChildrenArray(element.props.children).flatMap((child) => findElements(child, tag)),
  ];
}

function getHref(element: ReactElement): string {
  const { props } = element;
  if (
    typeof props !== "object" ||
    props === null ||
    !("href" in props) ||
    typeof props.href !== "string"
  ) {
    throw new Error("Expected navigation link to have an href");
  }
  return props.href;
}

function toChildrenArray(children: ReactNode): ReactNode[] {
  return Array.isArray(children) ? children : [children];
}
