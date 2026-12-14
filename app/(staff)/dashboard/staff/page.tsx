import { redirect } from "next/navigation";
import { io } from "next/cache";
import { Suspense } from "react";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { listStaffAction } from "@/app/actions/staff";
import { StaffDirectory } from "./staff-directory";

export default function StaffManagementPage() {
  return (
    <Suspense fallback={<StaffLoading />}>
      <StaffManagementContent />
    </Suspense>
  );
}

async function StaffManagementContent() {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "staff:manage")) redirect("/unauthorized");

  const result = await listStaffAction();

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">OPERATOR ACCOUNT</p>
          <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">Manage Staff</h1>
          <p className="mt-2 text-sm text-[#637168]">Review staff accounts, roles, and account status.</p>
        </div>
        <a
          className="flex h-11 items-center justify-center rounded bg-[#126d47] px-4 text-sm font-semibold text-white hover:bg-[#0e5c3b]"
          href="/dashboard/staff/create"
        >
          Create Account
        </a>
      </div>

      {result.success && result.staff ? (
        <StaffDirectory staff={result.staff} currentUserId={staff.id} />
      ) : (
        <div aria-live="polite" className="rounded border border-[#edcbbf] bg-[#fff5ef] px-4 py-3 text-sm text-[#8d4633]" role="alert">
          {result.error ?? "Could not load staff accounts."}
        </div>
      )}
    </div>
  );
}

function StaffLoading() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-10">
      <div className="h-7 w-48 animate-pulse rounded bg-[#dde6df]" />
      <div className="mt-3 h-4 w-72 animate-pulse rounded bg-[#e7ece8]" />
      <div className="mt-8 h-64 animate-pulse rounded border border-[#dce4de] bg-white" />
    </div>
  );
}