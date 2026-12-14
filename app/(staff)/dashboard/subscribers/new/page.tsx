import { io } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { prisma } from "@/app/lib/prisma";
import {
  listSubscriberRoutes,
  type SubscriberRouteOption,
} from "@/app/lib/subscribers/service";
import { SubscriberForm } from "../subscriber-form";

export default async function NewSubscriberPage() {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "subscribers:manage")) redirect("/unauthorized");

  let routes: SubscriberRouteOption[] | null = null;
  let loadError = false;
  try {
    routes = await listSubscriberRoutes(prisma);
  } catch (error) {
    console.error("[subscribers] Could not load routes for creation.", error);
    loadError = true;
  }
  if (loadError || routes === null) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
        <h1 className="text-3xl font-semibold text-[#15251d]">Add Subscriber</h1>
        <p aria-live="polite" className="mt-6 rounded border border-[#edcbbf] bg-[#fff5ef] px-4 py-3 text-sm text-[#8d4633]" role="alert">
          Could not load available routes. Refresh the page to try again.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <div className="mb-8">
        <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">CUSTOMER ACCOUNTS</p>
        <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">Add Subscriber</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#637168]">
          Create a subscriber account and assign it to an existing route.
        </p>
      </div>
      <section aria-labelledby="subscriber-form-heading" className="rounded border border-[#dce4de] bg-white p-5 sm:p-7">
        <h2 className="mb-6 text-base font-semibold text-[#15251d]" id="subscriber-form-heading">
          Subscriber information
        </h2>
        {routes.length > 0 ? (
          <SubscriberForm routes={routes} />
        ) : (
          <div className="rounded border border-[#dce4de] bg-[#f4f7f5] p-4 text-sm text-[#52655b]">
          Create a route before adding a subscriber. No routes are currently available.
          <Link className="ml-1 font-semibold text-[#126d47] underline" href="/dashboard">
            Return to the dashboard
          </Link>
          </div>
        )}
      </section>
    </div>
  );
}
