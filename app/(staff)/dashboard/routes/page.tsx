import { io } from "next/cache";
import { redirect } from "next/navigation";
import { listRoutesAction } from "@/app/actions/routes";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { RouteManagement } from "./route-management";

export default async function RoutesManagementPage() {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "routes:manage")) redirect("/unauthorized");

  const result = await listRoutesAction();

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <div className="mb-8">
        <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">NETWORK OPERATIONS</p>
        <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">Manage Routes</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[#637168]">
          Organize generator routes and review their subscriber assignments.
        </p>
      </div>
      {result.success ? (
        <RouteManagement initialRoutes={result.data} />
      ) : (
        <p
          aria-live="polite"
          className="rounded border border-[#edcbbf] bg-[#fff5ef] px-4 py-3 text-sm text-[#8d4633]"
          role="alert"
        >
          Could not load routes. Refresh the page to try again.
        </p>
      )}
    </div>
  );
}
