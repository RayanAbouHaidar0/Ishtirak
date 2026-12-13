import type { ReactNode } from "react";
import { Suspense } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/app/lib/auth/session";

export default function StaffLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f3f6f3]" />}>
      <StaffGate>{children}</StaffGate>
    </Suspense>
  );
}

async function StaffGate({ children }: { children: ReactNode }) {
  await io();
  if (!(await getCurrentStaff())) redirect("/login");
  return children;
}