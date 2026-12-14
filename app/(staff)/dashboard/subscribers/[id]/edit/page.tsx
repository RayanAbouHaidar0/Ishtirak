import { io } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { prisma } from "@/app/lib/prisma";
import {
  getSubscriber,
  listSubscriberRoutes,
  type SubscriberRouteOption,
  type SubscriberView,
} from "@/app/lib/subscribers/service";
import { SubscriberForm } from "../../subscriber-form";

export default async function EditSubscriberPage({
  params,
}: PageProps<"/dashboard/subscribers/[id]/edit">) {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "subscribers:manage")) redirect("/unauthorized");

  const { id } = await params;
  if (!isUuid(id)) notFound();

  let subscriber: SubscriberView | null = null;
  let routes: SubscriberRouteOption[] | null = null;
  let loadError = false;
  try {
    [subscriber, routes] = await Promise.all([
      getSubscriber(prisma, id),
      listSubscriberRoutes(prisma),
    ]);
  } catch (error) {
    console.error("[subscribers] Could not load subscriber for editing.", error);
    loadError = true;
  }
  if (loadError || routes === null) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
        <p aria-live="polite" className="rounded border border-[#edcbbf] bg-[#fff5ef] px-4 py-3 text-sm text-[#8d4633]" role="alert">
          Could not load the subscriber for editing. Refresh the page to try again.
        </p>
      </div>
    );
  }
  if (!subscriber) notFound();

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <a className="text-sm font-semibold text-[#126d47] hover:underline" href={`/dashboard/subscribers/${subscriber.id}`}>
        Back to subscriber details
      </a>
      <div className="mb-8 mt-5">
        <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">CUSTOMER ACCOUNTS</p>
        <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">Edit Subscriber</h1>
        <p className="mt-2 text-sm text-[#637168]">
          Update information for account {subscriber.accountNumber}. Linked readings and bills are preserved.
        </p>
      </div>
      <section aria-labelledby="subscriber-edit-heading" className="rounded border border-[#dce4de] bg-white p-5 sm:p-7">
        <h2 className="mb-6 text-base font-semibold text-[#15251d]" id="subscriber-edit-heading">
          Subscriber information
        </h2>
        <SubscriberForm routes={routes} subscriber={subscriber} />
      </section>
    </div>
  );
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
