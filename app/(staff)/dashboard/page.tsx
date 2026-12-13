import { logoutAction } from "@/app/actions/auth";
import { hasPermission } from "@/app/lib/auth/permissions";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { io } from "next/cache";
import { redirect } from "next/navigation";

export default async function DashboardPage() {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) return null;
  if (!hasPermission(staff.role, "dashboard:view")) redirect("/unauthorized");

  return (
    <main className="min-h-screen bg-[#f3f6f3] text-[#15251d]">
      <header className="flex h-16 items-center justify-between border-b border-[#dce4de] bg-white px-6 sm:px-10">
        <a className="text-sm font-bold tracking-[0.15em]" href="/dashboard">
          ISHTIRAK
        </a>
        <form action={logoutAction}>
          <button className="rounded px-3 py-2 text-sm font-medium text-[#52655b] hover:bg-[#f1f5f2] hover:text-[#15251d]" type="submit">
            Sign out
          </button>
        </form>
      </header>
      <section className="mx-auto max-w-6xl px-6 py-12 sm:px-10">
        <p className="text-xs font-semibold tracking-[0.14em] text-[#14734b]">
          STAFF WORKSPACE
        </p>
        <h1 className="mt-2 text-3xl font-semibold">Good to see you, {staff.name}</h1>
        <p className="mt-2 text-sm text-[#637168]">{staff.role}</p>
        {hasPermission(staff.role, "staff:manage") && (
          <a
            className="mt-6 inline-block text-sm font-semibold text-[#126d47] underline underline-offset-4"
            href="/dashboard/staff"
          >
            Manage staff accounts
          </a>
        )}
        <div className="mt-10 border-y border-[#dce4de] py-6">
          <p className="text-sm text-[#52655b]">
            Your workspace is ready. Operational modules will appear here as they are enabled for your role.
          </p>
        </div>
      </section>
    </main>
  );
}