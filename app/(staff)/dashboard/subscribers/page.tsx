import { io } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { prisma } from "@/app/lib/prisma";
import {
  listSubscriberRoutes,
  listSubscribers,
  type SubscriberPage,
  type SubscriberRouteOption,
} from "@/app/lib/subscribers/service";
import { SubscriberDirectory } from "./subscriber-directory";

export default async function SubscribersPage() {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "subscribers:manage")) redirect("/unauthorized");

  let directoryData: {
    initialPage: SubscriberPage;
    routes: SubscriberRouteOption[];
  } | null = null;
  try {
    const [initialPage, routes] = await Promise.all([
      listSubscribers(prisma, {
        search: "",
        routeId: null,
        status: "ALL",
        page: 1,
      }),
      listSubscriberRoutes(prisma),
    ]);
    directoryData = { initialPage, routes };
  } catch (error) {
    console.error("[subscribers] Could not load directory data.", error);
    directoryData = null;
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">CUSTOMER ACCOUNTS</p>
          <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">Subscriber Management</h1>
          <p className="mt-2 text-sm text-[#637168]">
            Maintain subscriber contact information, route assignments, and account status.
          </p>
        </div>
        <Link
          className="flex h-11 items-center justify-center rounded bg-[#126d47] px-4 text-sm font-semibold text-white hover:bg-[#0e5c3b]"
          href="/dashboard/subscribers/new"
        >
          Add subscriber
        </Link>
      </div>
      {directoryData ? (
        <SubscriberDirectory initialPage={directoryData.initialPage} routes={directoryData.routes} />
      ) : (
        <p aria-live="polite" className="rounded border border-[#edcbbf] bg-[#fff5ef] px-4 py-3 text-sm text-[#8d4633]" role="alert">
          Could not load the subscriber directory. Refresh the page to try again.
        </p>
      )}
    </div>
  );
}
