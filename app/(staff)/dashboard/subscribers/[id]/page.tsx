import { io } from "next/cache";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { prisma } from "@/app/lib/prisma";
import { getSubscriber, type SubscriberView } from "@/app/lib/subscribers/service";
import { SubscriberStatusBadge } from "../subscriber-status-badge";
import { SubscriberStatusControl } from "../subscriber-status-control";

export default async function SubscriberDetailsPage({
  params,
}: PageProps<"/dashboard/subscribers/[id]">) {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "subscribers:manage")) redirect("/unauthorized");

  const { id } = await params;
  if (!isUuid(id)) notFound();

  let subscriber: SubscriberView | null = null;
  let loadError = false;
  try {
    subscriber = await getSubscriber(prisma, id);
  } catch (error) {
    console.error("[subscribers] Could not load subscriber details.", error);
    loadError = true;
  }
  if (loadError) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
        <p aria-live="polite" className="rounded border border-[#edcbbf] bg-[#fff5ef] px-4 py-3 text-sm text-[#8d4633]" role="alert">
          Could not load subscriber details. Refresh the page to try again.
        </p>
      </div>
    );
  }
  if (!subscriber) notFound();

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <Link className="text-sm font-semibold text-[#126d47] hover:underline" href="/dashboard/subscribers">
        Back to subscribers
      </Link>
      <div className="mb-7 mt-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">SUBSCRIBER ACCOUNT</p>
          <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">{subscriber.name}</h1>
          <p className="mt-2 text-sm text-[#637168]">Account {subscriber.accountNumber}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            className="flex h-10 items-center rounded bg-[#126d47] px-4 text-sm font-semibold text-white hover:bg-[#0e5c3b]"
            href={`/dashboard/subscribers/${subscriber.id}/edit`}
          >
            Edit subscriber
          </Link>
          <SubscriberStatusControl
            active={subscriber.status === "ACTIVE"}
            id={subscriber.id}
            name={subscriber.name}
          />
        </div>
      </div>

      <section aria-labelledby="subscriber-details-heading" className="rounded border border-[#dce4de] bg-white p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#edf1ee] pb-4">
          <h2 className="text-base font-semibold text-[#15251d]" id="subscriber-details-heading">
            Subscriber information
          </h2>
          <SubscriberStatusBadge status={subscriber.status} />
        </div>
        <dl className="mt-5 grid gap-x-8 gap-y-6 sm:grid-cols-2">
          <Detail label="Account number" value={subscriber.accountNumber} />
          <Detail label="Full name" value={subscriber.name} />
          <Detail label="Phone number" value={subscriber.phone ?? "Not provided"} />
          <Detail label="Address" value={subscriber.address ?? "Not provided"} />
          <Detail
            label="Assigned route"
            value={`${subscriber.routeName}${subscriber.routeActive ? "" : " (Inactive)"}`}
          />
          <Detail label="Account status" value={subscriber.status === "ACTIVE" ? "Active" : "Inactive"} />
          <Detail label="Service plan" value={subscriber.planType === "METERED" ? "Metered" : "Fixed amperage"} />
          <Detail label="Amperage" value={subscriber.amperage === null ? "Not provided" : `${subscriber.amperage} A`} />
          <Detail
            label="Registration date"
            value={new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(subscriber.createdAt))}
          />
          <Detail
            label="Last updated"
            value={new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(subscriber.updatedAt))}
          />
          <div className="sm:col-span-2">
            <dt className="text-xs font-bold tracking-wide text-[#839087]">NOTES</dt>
            <dd className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#52655b]">{subscriber.notes || "No notes provided."}</dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="subscriber-history-heading" className="mt-6 rounded border border-[#dce4de] bg-white p-5 sm:p-7">
        <h2 className="text-base font-semibold text-[#15251d]" id="subscriber-history-heading">
          Account history
        </h2>
        <p className="mt-2 text-sm leading-6 text-[#637168]">
          Historical readings and bills remain linked to this subscriber. History views will be available with their respective management modules.
        </p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {["Subscriptions", "Meter readings", "Bills", "Payments"].map((item) => (
            <div className="rounded border border-[#edf1ee] bg-[#f8faf8] px-4 py-3" key={item}>
              <h3 className="text-sm font-semibold text-[#34483d]">{item}</h3>
              <p className="mt-1 text-xs text-[#77857d]">History view not included in this module.</p>
            </div>
          ))}
        </div>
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
