import { io } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import { listSubscriptions } from "@/app/lib/subscriptions/service";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { prisma } from "@/app/lib/prisma";
import { SubscriptionDirectory } from "./subscription-directory";

export default async function SubscriptionsPage() {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "subscribers:manage")) redirect("/unauthorized");

  let directory = null;
  try {
    directory = await listSubscriptions(prisma, {
      search: "",
      status: "ALL",
      page: 1,
    });
  } catch (error) {
    console.error("[subscriptions] Could not load the directory.", error);
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">CUSTOMER ACCOUNTS</p>
          <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">Subscription Management</h1>
          <p className="mt-2 text-sm text-[#637168]">
            Manage amperage subscriptions, effective dates, and account history.
          </p>
        </div>
        <Link
          className="flex h-11 items-center justify-center rounded bg-[#126d47] px-4 text-sm font-semibold text-white hover:bg-[#0e5c3b]"
          href="/dashboard/subscriptions/new"
        >
          Create subscription
        </Link>
      </div>
      {directory ? (
        <SubscriptionDirectory initialPage={directory} />
      ) : (
        <p aria-live="polite" className="rounded border border-[#edcbbf] bg-[#fff5ef] px-4 py-3 text-sm text-[#8d4633]" role="alert">
          Could not load subscriptions. Refresh the page to try again.
        </p>
      )}
    </div>
  );
}
