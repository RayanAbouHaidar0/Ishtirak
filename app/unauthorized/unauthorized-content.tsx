import { io } from "next/cache";
import { redirect } from "next/navigation";
import { logoutAction } from "@/app/actions/auth";
import type { UserRole } from "@/app/generated/prisma/enums";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { getDashboardNavigation } from "@/app/lib/dashboard/navigation";

export async function UnauthorizedAccess() {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");

  return <UnauthorizedPageContent staffName={staff.name} staffRole={staff.role} />;
}

export function UnauthorizedPageContent({
  staffName,
  staffRole,
}: {
  staffName: string;
  staffRole: UserRole;
}) {
  const navigation = getDashboardNavigation(staffRole);
  return (
    <main className="grid min-h-screen place-items-center bg-[#f3f6f3] px-6 text-center text-[#15251d]">
      <div className="w-full max-w-xl rounded border border-[#dce4de] bg-white p-8 shadow-sm">
        <p className="text-xs font-semibold tracking-[0.14em] text-[#14734b]">
          ACCESS RESTRICTED
        </p>
        <h1 className="mt-3 text-3xl font-semibold">
          This area is not available to your role.
        </h1>
        <p className="mt-3 text-sm text-[#637168]">
          Signed in as {staffName} · {staffRole}
        </p>
        <nav aria-label="Pages available to your role" className="mt-6">
          {navigation.length > 0 ? (
            <ul className="flex flex-wrap justify-center gap-3">
              {navigation.map((item) => (
                <li key={item.href}>
                  <a
                    className="inline-flex h-10 items-center rounded border border-[#dce4de] px-4 text-sm font-semibold text-[#126d47] hover:bg-[#f3f6f3]"
                    href={item.href}
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[#637168]">
              No dashboard pages are currently available for your role.
            </p>
          )}
        </nav>
        <form action={logoutAction} className="mt-7 border-t border-[#edf1ee] pt-5">
          <button
            className="h-11 rounded bg-[#126d47] px-5 text-sm font-semibold text-white hover:bg-[#0e5c3b]"
            type="submit"
          >
            Sign Out
          </button>
        </form>
      </div>
    </main>
  );
}
