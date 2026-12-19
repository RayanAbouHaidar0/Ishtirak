import { io } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { prisma } from "@/app/lib/prisma";
import { getSubscriptionPageOptions } from "@/app/lib/subscriptions/service";
import { SubscriptionForm } from "../subscription-form";

export default async function NewSubscriptionPage() {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "subscribers:manage")) redirect("/unauthorized");

  let options;
  try {
    options = await getSubscriptionPageOptions(prisma);
  } catch (error) {
    console.error("[subscriptions] Could not load creation options.", error);
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
        <h1 className="text-3xl font-semibold text-[#15251d]">Create Subscription</h1>
        <p aria-live="polite" className="mt-6 rounded border border-[#edcbbf] bg-[#fff5ef] px-4 py-3 text-sm text-[#8d4633]" role="alert">
          Could not load subscribers and locked tariff prices. Refresh the page to try again.
        </p>
      </div>
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <Link className="text-sm font-semibold text-[#126d47] hover:underline" href="/dashboard/subscriptions">
        Back to subscriptions
      </Link>
      <div className="mb-8 mt-5">
        <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">CUSTOMER ACCOUNTS</p>
        <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">Create Subscription</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#637168]">
          Select a fixed-amperage subscriber and a price from the latest locked tariff.
        </p>
      </div>
      <section aria-labelledby="subscription-create-heading" className="rounded border border-[#dce4de] bg-white p-5 sm:p-7">
        <h2 className="mb-6 text-base font-semibold text-[#15251d]" id="subscription-create-heading">
          Subscription details
        </h2>
        {options.subscribers.length > 0 && options.amperagePrices.length > 0 ? (
          <SubscriptionForm options={options} today={today} />
        ) : (
          <div className="rounded border border-dashed border-[#cfdad3] bg-[#f8faf8] px-6 py-10 text-center">
            {!options.subscribers.length ? (
              <>
                <p className="text-sm font-semibold text-[#34483d]">No eligible fixed-amperage subscribers available</p>
                <p className="mt-1 text-sm text-[#77857d]">Create an active fixed-amperage subscriber without an open subscription before adding another.</p>
                <Link className="mt-4 inline-block text-sm font-semibold text-[#126d47] underline" href="/dashboard/subscribers/new">
                  Add subscriber
                </Link>
              </>
            ) : (
              <>
                <p className="text-sm font-semibold text-[#34483d]">No locked amperage prices available</p>
                <p className="mt-1 text-sm text-[#77857d]">
                  {options.tariffMonth
                    ? `The latest locked tariff for ${options.tariffMonth} has no amperage prices.`
                    : "Lock a tariff with at least one amperage price before creating a subscription."}
                </p>
                <Link className="mt-4 inline-block text-sm font-semibold text-[#126d47] underline" href="/dashboard/prices">
                  Open Price Management
                </Link>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
