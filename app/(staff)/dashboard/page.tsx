import { hasPermission } from "@/app/lib/auth/permissions";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/app/lib/prisma";

export default async function DashboardPage() {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) return null;
  if (!hasPermission(staff.role, "dashboard:view")) redirect("/unauthorized");

  const isOperator = staff.role === "OPERATOR";
  const [
    totalUsers,
    activeUsers,
    roleCounts,
    totalRoutes,
    activeRoutes,
    totalSubscribers,
    activeSubscribers,
    totalBills,
  ] = isOperator
    ? await Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { active: true } }),
        prisma.user.groupBy({ by: ["role"], _count: { _all: true } }),
        prisma.route.count(),
        prisma.route.count({ where: { active: true } }),
        prisma.subscriber.count(),
        prisma.subscriber.count({ where: { status: "ACTIVE" } }),
        prisma.bill.count(),
      ])
    : [0, 0, [], 0, 0, 0, 0, 0];

  const roleCount = (role: string) =>
    roleCounts.find((item) => item.role === role)?._count._all ?? 0;

  return (
    <div className="px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <section className="mx-auto max-w-6xl">
        <p className="text-xs font-semibold tracking-[0.14em] text-[#14734b]">
          {isOperator ? "SYSTEM OVERVIEW" : "STAFF WORKSPACE"}
        </p>
        <h1 className="mt-2 text-3xl font-semibold">Good to see you, {staff.name}</h1>
        <p className="mt-2 text-sm text-[#637168]">{staff.role}</p>
        {isOperator && (
          <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Total users", totalUsers],
              ["Active users", activeUsers],
              ["Total routes", totalRoutes],
              ["Active routes", activeRoutes],
              ["Subscribers", totalSubscribers],
              ["Active subscribers", activeSubscribers],
              ["Bills", totalBills],
              ["Inactive users", totalUsers - activeUsers],
            ].map(([label, value]) => (
              <article key={String(label)} className="rounded border border-[#dce4de] bg-white p-4">
                <p className="text-xs font-bold uppercase text-[#7a8980]">{label}</p>
                <p className="mt-2 text-2xl font-semibold text-[#15251d]">{String(value)}</p>
              </article>
            ))}
          </div>
        )}

        {isOperator && (
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <section className="rounded border border-[#dce4de] bg-white p-5">
              <h2 className="text-sm font-semibold">User distribution</h2>
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                {["OPERATOR", "OFFICE", "READER", "COLLECTOR"].map((role) => (
                  <div key={role} className="rounded bg-[#f4f7f5] px-3 py-2">
                    <p className="text-xs text-[#7a8980]">{role}</p>
                    <p className="mt-1 text-lg font-semibold">{roleCount(role)}</p>
                  </div>
                ))}
              </div>
            </section>
            <section className="rounded border border-[#dce4de] bg-white p-5">
              <h2 className="text-sm font-semibold">Quick navigation</h2>
              <div className="mt-4 flex flex-col gap-2">
                <a className="rounded border border-[#dce4de] px-3 py-2 text-sm font-semibold text-[#126d47]" href="/dashboard/staff/create">Create Account</a>
                <a className="rounded border border-[#dce4de] px-3 py-2 text-sm font-semibold text-[#126d47]" href="/dashboard/staff">Manage Staff</a>
                <a className="rounded border border-[#dce4de] px-3 py-2 text-sm font-semibold text-[#126d47]" href="/dashboard/prices">Price Management</a>
              </div>
            </section>
          </div>
        )}

        {hasPermission(staff.role, "staff:manage") && (
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <a className="rounded border border-[#dce4de] bg-white p-5 transition hover:border-[#b8c9bf]" href="/dashboard/staff/create">
              <p className="text-xs font-bold tracking-[0.12em] text-[#14734b]">ACCOUNT</p>
              <h2 className="mt-2 text-lg font-semibold">Create Account</h2>
              <p className="mt-1 text-sm text-[#637168]">Add a new OPERATOR or staff account.</p>
            </a>
            <a className="rounded border border-[#dce4de] bg-white p-5 transition hover:border-[#b8c9bf]" href="/dashboard/staff">
              <p className="text-xs font-bold tracking-[0.12em] text-[#14734b]">STAFF</p>
              <h2 className="mt-2 text-lg font-semibold">Manage Staff</h2>
              <p className="mt-1 text-sm text-[#637168]">Search staff accounts and review roles and status.</p>
            </a>
          </div>
        )}
        <div className="mt-10 border-y border-[#dce4de] py-6">
          <p className="text-sm text-[#52655b]">
            Your workspace is ready. Operational modules will appear here as they are enabled for your role.
          </p>
        </div>
      </section>
    </div>
  );
}