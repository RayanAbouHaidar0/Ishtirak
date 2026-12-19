import { io } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { prisma } from "@/app/lib/prisma";
import { getReadingPageOptions } from "@/app/lib/readings/service";
import { ReadingForm } from "../reading-form";

export default async function NewReadingPage() {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "readings:create")) redirect("/unauthorized");

  let subscribers;
  try {
    ({ subscribers } = await getReadingPageOptions(prisma));
  } catch (error) {
    console.error("[readings] Could not load eligible subscribers.", error);
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
        <h1 className="text-3xl font-semibold text-[#15251d]">Record Electricity Reading</h1>
        <p aria-live="polite" className="mt-6 rounded border border-[#edcbbf] bg-[#fff5ef] px-4 py-3 text-sm text-[#8d4633]" role="alert">
          Could not load eligible subscribers. Refresh the page to try again.
        </p>
      </div>
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <Link className="text-sm font-semibold text-[#126d47] hover:underline" href="/dashboard/readings">Back to readings</Link>
      <div className="mb-8 mt-5">
        <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">METER OPERATIONS</p>
        <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">Record Electricity Reading</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#637168]">
          Record a monthly reading for an active metered subscriber. Consumption is calculated from the meter values.
        </p>
      </div>
      <section aria-labelledby="reading-form-heading" className="rounded border border-[#dce4de] bg-white p-5 sm:p-7">
        <h2 className="mb-6 text-base font-semibold text-[#15251d]" id="reading-form-heading">Reading details</h2>
        {subscribers.length ? (
          <ReadingForm subscribers={subscribers} today={today} />
        ) : (
          <div className="rounded border border-dashed border-[#cfdad3] bg-[#f8faf8] px-6 py-10 text-center">
            <p className="text-sm font-semibold text-[#34483d]">No eligible subscribers available</p>
            <p className="mt-1 text-sm text-[#77857d]">Only active metered subscribers can receive readings.</p>
          </div>
        )}
      </section>
    </div>
  );
}
