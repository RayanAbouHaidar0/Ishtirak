import type { ReactNode } from "react";
import { Suspense } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { getDashboardNavigation } from "@/app/lib/dashboard/navigation";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { DashboardShell } from "./dashboard/dashboard-shell";

export default function StaffLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f3f6f3]" />}>
      <StaffGate>{children}</StaffGate>
    </Suspense>
  );
}

async function StaffGate({ children }: { children: ReactNode }) {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  const navigationItems = getDashboardNavigation(staff.role);

  return (
    <DashboardShell
      navigationItems={navigationItems}
      staffName={staff.name}
      staffRole={staff.role}
    >
      {children}
    </DashboardShell>
  );
}