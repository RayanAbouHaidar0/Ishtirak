import { redirect } from "next/navigation";
import { io } from "next/cache";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { StaffForm } from "./staff-form";

export default async function StaffManagementPage() {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "staff:manage")) redirect("/unauthorized");

  return (
    <main className="min-h-screen bg-[#f3f6f3] px-6 py-10 text-[#15251d] sm:px-10">
      <div className="mx-auto max-w-5xl">
        <a className="text-sm font-bold tracking-[0.15em]" href="/dashboard">
          ISHTIRAK
        </a>
        <p className="mt-12 text-xs font-semibold tracking-[0.14em] text-[#14734b]">
          OPERATOR ONLY
        </p>
        <h1 className="mt-2 text-3xl font-semibold">Add staff account</h1>
        <p className="mt-2 text-sm text-[#637168]">
          New staff sign in with their work email and password.
        </p>
        <StaffForm />
      </div>
    </main>
  );
}