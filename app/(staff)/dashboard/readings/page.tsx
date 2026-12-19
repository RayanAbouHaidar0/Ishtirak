import { io } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { prisma } from "@/app/lib/prisma";
import { getReadingPageOptions, listReadings } from "@/app/lib/readings/service";
import { ReadingDirectory } from "./reading-directory";

export default async function ReadingsPage() {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "readings:view")) redirect("/unauthorized");

  let pageData: Awaited<ReturnType<typeof listReadings>> | null = null;
  let optionsData: Awaited<ReturnType<typeof getReadingPageOptions>> | null = null;
  try {
    [pageData, optionsData] = await Promise.all([
      listReadings(prisma, {
        search: "",
        routeId: null,
        billingMonth: null,
        page: 1,
      }),
      getReadingPageOptions(prisma),
    ]);
  } catch (error) {
    console.error("[readings] Could not load directory.", error);
  }

  if (!pageData || !optionsData) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
        <h1 className="text-3xl font-semibold text-[#15251d]">Electricity Readings</h1>
        <p aria-live="polite" className="mt-6 rounded border border-[#edcbbf] bg-[#fff5ef] px-4 py-3 text-sm text-[#8d4633]" role="alert">
          Could not load readings. Refresh the page to try again.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">METER OPERATIONS</p>
          <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">Electricity Readings</h1>
          <p className="mt-2 text-sm text-[#637168]">Browse and review monthly meter readings.</p>
        </div>
        {hasPermission(staff.role, "readings:create") && (
          <Link className="flex h-11 items-center justify-center rounded bg-[#126d47] px-4 text-sm font-semibold text-white hover:bg-[#0e5c3b]" href="/dashboard/readings/new">
            Record reading
          </Link>
        )}
      </div>
      <ReadingDirectory initialPage={pageData} routes={optionsData.routes} />
    </div>
  );
}
