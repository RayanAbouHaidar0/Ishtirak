import { io } from "next/cache";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { prisma } from "@/app/lib/prisma";
import { getReading } from "@/app/lib/readings/service";

export default async function ReadingDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "readings:view")) redirect("/unauthorized");

  const { id } = await params;
  if (!isUuid(id)) notFound();

  let reading;
  try {
    reading = await getReading(prisma, id);
  } catch (error) {
    console.error("[readings] Could not load reading details.", error);
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
        <p aria-live="polite" className="rounded border border-[#edcbbf] bg-[#fff5ef] px-4 py-3 text-sm text-[#8d4633]" role="alert">
          Could not load reading details. Refresh the page to try again.
        </p>
      </div>
    );
  }
  if (!reading) notFound();

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <Link className="text-sm font-semibold text-[#126d47] hover:underline" href="/dashboard/readings">Back to readings</Link>
      <div className="mb-7 mt-5">
        <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">READING HISTORY</p>
        <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">{reading.subscriberName}</h1>
        <p className="mt-2 text-sm text-[#637168]">Account {reading.accountNumber} · Route {reading.routeName}</p>
      </div>
      <section aria-labelledby="reading-details-heading" className="rounded border border-[#dce4de] bg-white p-5 sm:p-7">
        <h2 className="border-b border-[#edf1ee] pb-4 text-base font-semibold text-[#15251d]" id="reading-details-heading">Reading details</h2>
        <dl className="mt-5 grid gap-x-8 gap-y-6 sm:grid-cols-2">
          <Detail label="Billing month" value={reading.billingMonth.slice(0, 7)} />
          <Detail label="Reading date" value={reading.readingDate} />
          <Detail label="Previous meter reading" value={reading.previousReading.toLocaleString()} />
          <Detail label="Current meter reading" value={reading.currentReading.toLocaleString()} />
          <Detail label="Consumed kWh" value={reading.consumptionKwh.toLocaleString()} />
          <Detail label="Status" value={reading.status} />
          <Detail label="Recorded by" value={reading.enteredByName} />
          <Detail label="Recorded at" value={new Date(reading.recordedAt).toLocaleString()} />
          <Detail label="Notes" value={reading.notes ?? "No notes"} />
        </dl>
        <p className="mt-6 border-t border-[#edf1ee] pt-4 text-xs text-[#77857d]">
          Readings are preserved as submitted and cannot be overwritten.
        </p>
      </section>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-bold tracking-wide text-[#839087]">{label.toUpperCase()}</dt>
      <dd className="mt-1 break-words text-sm text-[#34483d]">{value}</dd>
    </div>
  );
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
