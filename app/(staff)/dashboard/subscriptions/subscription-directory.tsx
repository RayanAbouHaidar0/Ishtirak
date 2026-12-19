"use client";

import { startTransition, useState, type FormEvent } from "react";
import { listSubscriptionsAction, type SubscriptionActionError } from "@/app/actions/subscriptions";
import type { SubscriptionPage, SubscriptionStatus } from "@/app/lib/subscriptions/service";

type Filters = {
  search: string;
  status: "ALL" | SubscriptionStatus;
};

const errorMessages: Record<SubscriptionActionError, string> = {
  INVALID_INPUT: "Check the filters and try again.",
  NOT_FOUND: "The subscription could not be found.",
  SUBSCRIBER_NOT_FOUND: "The subscriber could not be found.",
  SUBSCRIBER_INACTIVE: "The subscriber is inactive.",
  SUBSCRIBER_PLAN_UNSUPPORTED: "The subscriber does not have the fixed-amperage plan.",
  NO_LOCKED_TARIFF: "There is no locked tariff available.",
  AMPERAGE_UNAVAILABLE: "The selected amperage is no longer available.",
  OPEN_SUBSCRIPTION_EXISTS: "This subscriber already has an open subscription.",
  INVALID_TRANSITION: "That operation is not valid for this subscription.",
  UNCHANGED: "The subscription is unchanged.",
  EFFECTIVE_DATE_ORDER: "The event date cannot be earlier than the latest event.",
  FUTURE_EFFECTIVE_DATE: "Future event dates are not allowed.",
  CONCURRENT_CHANGE: "The subscription list changed. Refresh and try again.",
  DATABASE_ERROR: "Could not load subscriptions. Try again.",
};

export function SubscriptionDirectory({ initialPage }: { initialPage: SubscriptionPage }) {
  const [data, setData] = useState(initialPage);
  const [filters, setFilters] = useState<Filters>({ search: "", status: "ALL" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function load(page: number, nextFilters = filters) {
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await listSubscriptionsAction({ ...nextFilters, page });
      if (result.success) setData(result.data);
      else setError(errorMessages[result.error]);
      setPending(false);
    });
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    load(1);
  }

  function clearFilters() {
    const cleared: Filters = { search: "", status: "ALL" };
    setFilters(cleared);
    load(1, cleared);
  }

  return (
    <div>
      <form className="mb-5 grid gap-3 rounded border border-[#dce4de] bg-white p-4 sm:grid-cols-[minmax(220px,1fr)_190px_auto_auto]" onSubmit={applyFilters}>
        <div>
          <label className="sr-only" htmlFor="subscription-search">Search by subscriber name or phone</label>
          <input
            className="h-11 w-full rounded border border-[#cbd4ce] px-3 text-sm outline-none focus:border-[#14734b]"
            id="subscription-search"
            onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))}
            placeholder="Subscriber name or phone"
            type="search"
            value={filters.search}
          />
        </div>
        <div>
          <label className="sr-only" htmlFor="subscription-status">Filter by subscription status</label>
          <select
            className="h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm outline-none focus:border-[#14734b]"
            id="subscription-status"
            onChange={(event) => {
              const status = event.target.value;
              if (status === "ALL" || status === "ACTIVE" || status === "SUSPENDED" || status === "TERMINATED") {
                setFilters((current) => ({ ...current, status }));
              }
            }}
            value={filters.status}
          >
            <option value="ALL">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="TERMINATED">Terminated</option>
          </select>
        </div>
        <button className="h-11 rounded bg-[#126d47] px-4 text-sm font-semibold text-white disabled:opacity-60" disabled={pending} type="submit">
          Apply filters
        </button>
        <button className="h-11 rounded border border-[#dce4de] px-4 text-sm font-semibold text-[#52655b] disabled:opacity-60" disabled={pending} onClick={clearFilters} type="button">
          Clear
        </button>
      </form>

      {pending && <p aria-live="polite" className="mb-3 text-sm text-[#637168]" role="status">Loading subscriptions...</p>}
      {error && <p aria-live="polite" className="mb-4 rounded border border-[#edcbbf] bg-[#fff5ef] px-3 py-2.5 text-sm text-[#8d4633]" role="alert">{error}</p>}

      {!data.totalCount ? (
        <div className="rounded border border-dashed border-[#cfdad3] bg-[#f8faf8] px-6 py-12 text-center">
          <p className="text-sm font-semibold text-[#34483d]">No subscriptions found</p>
          <p className="mt-1 text-sm text-[#77857d]">
            {filters.search || filters.status !== "ALL"
              ? "Try changing or clearing the filters."
              : "Create a subscription to begin building the directory."}
          </p>
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded border border-[#dce4de] md:block">
            <table className="w-full border-collapse text-left">
              <thead className="bg-[#eef3ef] text-[11px] font-bold tracking-[0.08em] text-[#627269]">
                <tr>
                  <th className="px-4 py-3">SUBSCRIBER</th>
                  <th className="px-4 py-3">PHONE</th>
                  <th className="px-4 py-3">ROUTE</th>
                  <th className="px-4 py-3">AMPERAGE</th>
                  <th className="px-4 py-3">MONTHLY PRICE</th>
                  <th className="px-4 py-3">START DATE</th>
                  <th className="px-4 py-3">STATUS</th>
                  <th className="px-4 py-3">DETAILS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1ee] bg-white">
                {data.items.map((subscription) => (
                  <tr key={subscription.id}>
                    <td className="px-4 py-4">
                      <p className="text-sm font-semibold text-[#1b2d22]">{subscription.subscriberName}</p>
                      <p className="mt-1 text-xs text-[#77857d]">{subscription.accountNumber}</p>
                    </td>
                    <td className="px-4 py-4 text-sm text-[#52655b]">{subscription.phone ?? "-"}</td>
                    <td className="px-4 py-4 text-sm text-[#52655b]">{subscription.routeName}</td>
                    <td className="px-4 py-4 text-sm text-[#34483d]">{subscription.amperage} A</td>
                    <td className="px-4 py-4 text-sm text-[#34483d]">{subscription.monthlyPrice}</td>
                    <td className="px-4 py-4 text-sm text-[#52655b]">{subscription.startDate}</td>
                    <td className="px-4 py-4"><StatusBadge status={subscription.status} /></td>
                    <td className="px-4 py-4">
                      <a className="text-sm font-semibold text-[#126d47] hover:underline" href={`/dashboard/subscriptions/${subscription.id}`}>View</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 md:hidden">
            {data.items.map((subscription) => (
              <article className="rounded border border-[#dce4de] bg-white p-4" key={subscription.id}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold tracking-wide text-[#77857d]">{subscription.accountNumber}</p>
                    <h2 className="mt-1 text-sm font-semibold text-[#1b2d22]">{subscription.subscriberName}</h2>
                  </div>
                  <StatusBadge status={subscription.status} />
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                  <Detail label="Phone" value={subscription.phone ?? "-"} />
                  <Detail label="Route" value={subscription.routeName} />
                  <Detail label="Amperage" value={`${subscription.amperage} A`} />
                  <Detail label="Monthly price" value={subscription.monthlyPrice} />
                  <Detail label="Start date" value={subscription.startDate} />
                </dl>
                <a className="mt-4 inline-block border-t border-[#edf1ee] pt-3 text-sm font-semibold text-[#126d47]" href={`/dashboard/subscriptions/${subscription.id}`}>View details</a>
              </article>
            ))}
          </div>
          <div className="mt-4 flex flex-col gap-3 rounded border border-[#dce4de] bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p aria-live="polite" className="text-sm text-[#637168]">
              {data.totalCount} subscription{data.totalCount === 1 ? "" : "s"} · Page {data.page} of {data.totalPages}
            </p>
            <div className="flex gap-2">
              <button className="h-9 rounded border border-[#cbd4ce] px-3 text-sm font-semibold text-[#34483d] disabled:opacity-50" disabled={pending || data.page <= 1} onClick={() => load(data.page - 1)} type="button">Previous</button>
              <button className="h-9 rounded border border-[#cbd4ce] px-3 text-sm font-semibold text-[#34483d] disabled:opacity-50" disabled={pending || data.page >= data.totalPages} onClick={() => load(data.page + 1)} type="button">Next</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function StatusBadge({ status }: { status: SubscriptionStatus }) {
  const classes = {
    ACTIVE: "bg-[#e8f1ec] text-[#126d47]",
    SUSPENDED: "bg-[#fff4d8] text-[#80631c]",
    TERMINATED: "bg-[#f1ecea] text-[#79584c]",
  }[status];
  return <span className={`inline-flex rounded px-2 py-1 text-xs font-bold ${classes}`}>{status}</span>;
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div><dt className="font-bold text-[#839087]">{label}</dt><dd className="mt-1 truncate text-[#52655b]">{value}</dd></div>;
}
