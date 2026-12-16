import { io } from "next/cache";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { prisma } from "@/app/lib/prisma";
import { getLatestAmperagePrices, getSubscription } from "@/app/lib/subscriptions/service";
import { StatusBadge } from "../subscription-directory";
import { SubscriptionControls } from "../subscription-controls";

export default async function SubscriptionDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "subscribers:manage")) redirect("/unauthorized");

  const { id } = await params;
  if (!isUuid(id)) notFound();

  let subscription;
  let amperagePrices;
  try {
    [subscription, amperagePrices] = await Promise.all([
      getSubscription(prisma, id),
      getLatestAmperagePrices(prisma),
    ]);
  } catch (error) {
    console.error("[subscriptions] Could not load subscription details.", error);
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
        <p aria-live="polite" className="rounded border border-[#edcbbf] bg-[#fff5ef] px-4 py-3 text-sm text-[#8d4633]" role="alert">
          Could not load subscription details. Refresh the page to try again.
        </p>
      </div>
    );
  }
  if (!subscription) notFound();

  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <Link className="text-sm font-semibold text-[#126d47] hover:underline" href="/dashboard/subscriptions">
        Back to subscriptions
      </Link>
      <div className="mb-7 mt-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">SUBSCRIPTION ACCOUNT</p>
          <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">{subscription.subscriberName}</h1>
          <p className="mt-2 text-sm text-[#637168]">
            Account {subscription.accountNumber} · Route {subscription.routeName}
          </p>
        </div>
        <StatusBadge status={subscription.status} />
      </div>

      <section aria-labelledby="subscription-info-heading" className="rounded border border-[#dce4de] bg-white p-5 sm:p-7">
        <h2 className="border-b border-[#edf1ee] pb-4 text-base font-semibold text-[#15251d]" id="subscription-info-heading">
          Subscription information
        </h2>
        <dl className="mt-5 grid gap-x-8 gap-y-6 sm:grid-cols-2">
          <Detail label="Subscriber" value={subscription.subscriberName} />
          <Detail label="Account number" value={subscription.accountNumber} />
          <Detail label="Phone number" value={subscription.phone ?? "Not provided"} />
          <Detail label="Assigned route" value={subscription.routeName} />
          <Detail label="Amperage" value={`${subscription.amperage} A`} />
          <Detail label="Monthly price snapshot" value={subscription.monthlyPrice} />
          <Detail label="Source tariff" value={subscription.tariffMonth} />
          <Detail label="Start date" value={subscription.startDate} />
          <Detail label="Status" value={subscription.status} />
          <Detail label="Created by" value={subscription.createdByName} />
        </dl>
      </section>

      {subscription.status !== "TERMINATED" && (
        <section aria-labelledby="subscription-manage-heading" className="mt-6 rounded border border-[#dce4de] bg-white p-5 sm:p-7">
          <h2 className="text-base font-semibold text-[#15251d]" id="subscription-manage-heading">
            Manage subscription
          </h2>
          <p className="mt-1 text-sm text-[#637168]">
            Changes use the latest locked tariff and are saved with an effective date.
          </p>
          <SubscriptionControls
            amperagePrices={amperagePrices}
            currentAmperage={subscription.amperage}
            id={subscription.id}
            status={subscription.status}
            today={today}
          />
        </section>
      )}

      <section aria-labelledby="subscription-history-heading" className="mt-6 rounded border border-[#dce4de] bg-white p-5 sm:p-7">
        <div className="border-b border-[#edf1ee] pb-4">
          <h2 className="text-base font-semibold text-[#15251d]" id="subscription-history-heading">
            Subscription history
          </h2>
          <p className="mt-1 text-sm text-[#637168]">Events are append-only and listed by effective date.</p>
        </div>
        {subscription.history.length > 0 ? (
          <ol className="divide-y divide-[#edf1ee]">
            {subscription.history.map((item) => (
              <li className="grid gap-3 py-4 sm:grid-cols-[140px_1fr_auto]" key={item.id}>
                <time className="text-sm font-semibold text-[#34483d]" dateTime={item.effectiveDate}>{item.effectiveDate}</time>
                <div>
                  <p className="text-sm font-semibold text-[#15251d]">{formatEvent(item.event)}</p>
                  <p className="mt-1 text-sm text-[#637168]">
                    {item.status} · {item.amperage} A · {item.monthlyPrice} / month · tariff {item.tariffMonth}
                  </p>
                  <p className="mt-1 text-xs text-[#77857d]">Recorded by {item.actorName}</p>
                </div>
                <span className="h-fit w-fit rounded bg-[#f3f6f3] px-2 py-1 text-xs font-semibold text-[#52655b]">{item.status}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="py-6 text-sm text-[#77857d]">No history events recorded.</p>
        )}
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

function formatEvent(event: string) {
  return {
    CREATED: "Subscription created",
    AMPERAGE_CHANGED: "Amperage changed",
    SUSPENDED: "Subscription suspended",
    REACTIVATED: "Subscription reactivated",
    TERMINATED: "Subscription terminated",
  }[event] ?? event;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
