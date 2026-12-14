"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { logoutAction } from "@/app/actions/auth";

const navigation = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/dashboard/subscribers", label: "Manage Subscribers", exactPrefix: true, requiredPermission: "subscribers" },
  { href: "/dashboard/routes", label: "Manage Routes", exactPrefix: true, requiredPermission: "routes" },
  { href: "/dashboard/staff/create", label: "Create Account" },
  { href: "/dashboard/staff", label: "Manage Staff", exactPrefix: true },
  { href: "/dashboard/prices", label: "Price Management", exactPrefix: true },
];

type DashboardShellProps = {
  children: ReactNode;
  staffName: string;
  staffRole: string;
  canManageStaff: boolean;
  canManageSubscribers: boolean;
  canManageRoutes: boolean;
};

export function DashboardShell({
  children,
  staffName,
  staffRole,
  canManageStaff,
  canManageSubscribers,
  canManageRoutes,
}: DashboardShellProps) {
  const pathname = usePathname();

  const visibleNavigation = navigation.filter((item) => {
    if (item.href === "/dashboard") return true;
    if (item.requiredPermission === "subscribers") return canManageSubscribers;
    if (item.requiredPermission === "routes") return canManageRoutes;
    return canManageStaff;
  });

  return (
    <div className="min-h-screen bg-[#f3f6f3] text-[#15251d]">
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#dce4de] bg-white px-4 sm:px-6 lg:hidden">
        <a className="text-sm font-bold tracking-[0.15em]" href="/dashboard">
          ISHTIRAK
        </a>
        <form action={logoutAction}>
          <button className="rounded px-3 py-2 text-sm font-semibold text-[#52655b] hover:bg-[#edf3ef]" type="submit">
            Sign out
          </button>
        </form>
      </header>

      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-[#dce4de] bg-white lg:flex">
        <div className="flex h-16 items-center border-b border-[#edf1ee] px-6">
          <a className="text-sm font-bold tracking-[0.15em]" href="/dashboard">
            ISHTIRAK
          </a>
        </div>

        <nav aria-label="Dashboard navigation" className="flex-1 px-3 py-5">
          <p className="px-3 pb-2 text-[10px] font-bold tracking-[0.16em] text-[#8a998f]">
            WORKSPACE
          </p>
          <div className="space-y-1">
            {visibleNavigation.map((item) => {
              const active = item.href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname === item.href || (item.exactPrefix && pathname.startsWith(`${item.href}/`));

              return (
                <a
                  key={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-11 items-center rounded px-3 text-sm font-semibold transition ${
                    active
                      ? "bg-[#e8f1ec] text-[#126d47]"
                      : "text-[#52655b] hover:bg-[#f3f6f3] hover:text-[#15251d]"
                  }`}
                  href={item.href}
                >
                  {item.label}
                </a>
              );
            })}
          </div>
        </nav>

        <div className="border-t border-[#edf1ee] p-4">
          <div className="mb-3 px-2">
            <p className="truncate text-sm font-semibold text-[#15251d]">{staffName}</p>
            <p className="text-xs text-[#7a8980]">{staffRole}</p>
          </div>
          <form action={logoutAction}>
            <button className="h-10 w-full rounded border border-[#dce4de] text-sm font-semibold text-[#52655b] hover:bg-[#f3f6f3]" type="submit">
              Sign out
            </button>
          </form>
        </div>
      </aside>

      <main className="lg:pl-64">
        <nav aria-label="Mobile dashboard navigation" className="flex gap-2 overflow-x-auto border-b border-[#dce4de] bg-white px-4 py-3 lg:hidden">
          {visibleNavigation.map((item) => {
            const active = item.href === "/dashboard"
              ? pathname === "/dashboard"
              : pathname === item.href || (item.exactPrefix && pathname.startsWith(`${item.href}/`));
            return (
              <a
                key={item.href}
                aria-current={active ? "page" : undefined}
                className={`shrink-0 rounded px-3 py-2 text-xs font-semibold ${active ? "bg-[#e8f1ec] text-[#126d47]" : "text-[#52655b]"}`}
                href={item.href}
              >
                {item.label}
              </a>
            );
          })}
        </nav>
        {children}
      </main>
    </div>
  );
}
