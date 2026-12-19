import { Suspense } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { prisma } from "@/app/lib/prisma";
import {
  getBillingRoutes,
  listBills,
  type BillPage,
  type BillRouteOption,
} from "@/app/lib/billing/service";
import { BillingDirectory } from "./billing-directory";

export default function BillingPage() {
  return (
    <Suspense fallback={<BillingLoading />}>
      <BillingPageContent />
    </Suspense>
  );
}

async function BillingPageContent() {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "bills:manage")) redirect("/unauthorized");

  let initialPage: BillPage | null = null;
  let routes: BillRouteOption[] = [];
  let loadFailed = false;
  try {
    [initialPage, routes] = await Promise.all([
      listBills(prisma, {
        search: "",
        routeId: null,
        billingMonth: null,
        status: "ALL",
        page: 1,
      }),
      getBillingRoutes(prisma),
    ]);
  } catch (error) {
    console.error("[billing] Could not load the dashboard.", error);
    loadFailed = true;
  }

  if (loadFailed || !initialPage) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
        <h1 className="text-3xl font-semibold text-[#15251d]">Billing Management</h1>
        <p aria-live="polite" className="mt-6 rounded border border-[#edcbbf] bg-[#fff5ef] px-4 py-3 text-sm text-[#8d4633]" role="alert">
          Could not load billing data. Refresh the page to try again.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <div className="mb-7">
        <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">FINANCIAL OPERATIONS</p>
        <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">Billing Management</h1>
        <p className="mt-2 text-sm text-[#637168]">
          Preview monthly charges, transfer outstanding balances, and review immutable bill snapshots.
        </p>
      </div>
      <BillingDirectory initialPage={initialPage} routes={routes} />
    </div>
  );
}

function BillingLoading() {
  return (
    <div
      aria-label="Loading billing dashboard"
      className="mx-auto max-w-7xl animate-pulse px-4 py-8 sm:px-6 lg:px-10 lg:py-10"
      role="status"
    >
      <div className="h-8 w-64 rounded bg-[#dde6df]" />
      <div className="mt-6 h-32 rounded border border-[#dce4de] bg-white" />
      <div className="mt-5 h-64 rounded border border-[#dce4de] bg-white" />
    </div>
  );
}
