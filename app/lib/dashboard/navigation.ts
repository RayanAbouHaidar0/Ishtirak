import { UserRole } from "@/app/generated/prisma/enums";
import { hasPermission, type Permission } from "@/app/lib/auth/permissions";

export type DashboardNavigationItem = {
  href: string;
  label: string;
  requiredPermission: Permission;
  exactPrefix?: boolean;
};

export const dashboardNavigation: readonly DashboardNavigationItem[] = [
  { href: "/dashboard", label: "Dashboard", requiredPermission: "dashboard:view" },
  { href: "/dashboard/subscribers", label: "Manage Subscribers", exactPrefix: true, requiredPermission: "subscribers:manage" },
  { href: "/dashboard/subscriptions", label: "Manage Subscriptions", exactPrefix: true, requiredPermission: "subscribers:manage" },
  { href: "/dashboard/readings", label: "Electricity Readings", exactPrefix: true, requiredPermission: "readings:view" },
  { href: "/dashboard/billing", label: "Billing Management", exactPrefix: true, requiredPermission: "bills:manage" },
  { href: "/dashboard/payments", label: "Payment Management", exactPrefix: true, requiredPermission: "payments:create" },
  { href: "/dashboard/routes", label: "Manage Routes", exactPrefix: true, requiredPermission: "routes:manage" },
  { href: "/dashboard/staff/create", label: "Create Account", requiredPermission: "staff:manage" },
  { href: "/dashboard/staff", label: "Manage Staff", exactPrefix: true, requiredPermission: "staff:manage" },
  { href: "/dashboard/prices", label: "Price Management", exactPrefix: true, requiredPermission: "tariffs:manage" },
];

export function getDashboardNavigation(role: UserRole) {
  return dashboardNavigation.filter((item) => hasPermission(role, item.requiredPermission));
}
