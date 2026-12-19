"use client";

import { startTransition, useState, type FormEvent } from "react";
import Link from "next/link";
import { listReadingsAction, type ReadingActionError } from "@/app/actions/readings";
import type {
  ReadingPage,
  ReadingRouteOption,
} from "@/app/lib/readings/service";

type Filters = { search: string; routeId: string; billingMonth: string };

const errorMessages: Record<ReadingActionError, string> = {
  INVALID_INPUT: "Check the filters and try again.",
  SUBSCRIBER_NOT_FOUND: "The subscriber could not be found.",
  SUBSCRIBER_NOT_ELIGIBLE: "The subscriber is not eligible for readings.",
  DUPLICATE_READING: "A reading already exists for that billing month.",
  NOT_FOUND: "The reading could not be found.",
  CONCURRENT_CHANGE: "The reading list changed. Refresh and try again.",
  DATABASE_ERROR: "Could not load readings. Try again.",
};

export function ReadingDirectory({
  initialPage,
  routes,
}: {
  initialPage: ReadingPage;
  routes: ReadingRouteOption[];
}) {
  const [data, setData] = useState(initialPage);
  const [filters, setFilters] = useState<Filters>({
    search: "",
    routeId: "",
    billingMonth: "",
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function load(page: number, nextFilters = filters) {
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await listReadingsAction({ ...nextFilters, page });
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
    const cleared = { search: "", routeId: "", billingMonth: "" };
    setFilters(cleared);
    load(1, cleared);
  }

  return (
    <div>
      <form
        className="mb-5 grid gap-3 rounded border border-[#dce4de] bg-white p-4 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1fr)_200px_180px_auto_auto]"
        onSubmit={applyFilters}
      >
        <div>
          <label className="sr-only" htmlFor="reading-search">Search subscribers</label>
          <input
            className="h-11 w-full rounded border border-[#cbd4ce] px-3 text-sm outline-none focus:border-[#14734b]"
            id="reading-search"
            onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))}
            placeholder="Name, account number, or phone"
            type="search"
            value={filters.search}
          />
        </div>
        <div>
          <label className="sr-only" htmlFor="reading-route-filter">Filter by route</label>
          <select
            className="h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm"
            id="reading-route-filter"
            onChange={(event) => setFilters((current) => ({ ...current, routeId: event.target.value }))}
            value={filters.routeId}
          >
            <option value="">All routes</option>
            {routes.map((route) => <option key={route.id} value={route.id}>{route.name}</option>)}
          </select>
        </div>
        <div>
          <label className="sr-only" htmlFor="reading-month-filter">Filter by billing month</label>
          <input
            className="h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm"
            id="reading-month-filter"
            onChange={(event) => setFilters((current) => ({ ...current, billingMonth: event.target.value }))}
            type="month"
            value={filters.billingMonth}
          />
        </div>
        <button className="h-11 rounded bg-[#126d47] px-4 text-sm font-semibold text-white disabled:opacity-60" disabled={pending} type="submit">
          Apply filters
        </button>
        <button className="h-11 rounded border border-[#dce4de] px-4 text-sm font-semibold text-[#52655b] disabled:opacity-60" disabled={pending} onClick={clearFilters} type="button">
          Clear
        </button>
      </form>

      {pending && <p aria-live="polite" className="mb-3 text-sm text-[#637168]" role="status">Loading readings...</p>}
      {error && <p aria-live="polite" className="mb-4 rounded border border-[#edcbbf] bg-[#fff5ef] px-3 py-2.5 text-sm text-[#8d4633]" role="alert">{error}</p>}

      {data.items.length === 0 ? (
        <div className="rounded border border-dashed border-[#cfdad3] bg-[#f8faf8] px-6 py-12 text-center">
          <p className="text-sm font-semibold text-[#34483d]">No readings found</p>
          <p className="mt-1 text-sm text-[#77857d]">
            {filters.search || filters.routeId || filters.billingMonth
              ? "Try changing or clearing the filters."
              : "Recorded readings will appear here."}
          </p>
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded border border-[#dce4de] md:block">
            <table className="w-full border-collapse text-left">
              <thead className="bg-[#eef3ef] text-[11px] font-bold tracking-[0.08em] text-[#627269]">
                <tr>
                  <th className="px-4 py-3">BILLING MONTH</th>
                  <th className="px-4 py-3">ACCOUNT / SUBSCRIBER</th>
                  <th className="px-4 py-3">ROUTE</th>
                  <th className="px-4 py-3">READING DATE</th>
                  <th className="px-4 py-3">PREVIOUS</th>
                  <th className="px-4 py-3">CURRENT</th>
                  <th className="px-4 py-3">CONSUMED (KWH)</th>
                  <th className="px-4 py-3">STATUS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1ee] bg-white">
                {data.items.map((reading) => (
                  <tr key={reading.id}>
                    <td className="px-4 py-4 text-sm">{reading.billingMonth.slice(0, 7)}</td>
                    <td className="px-4 py-4 text-sm">
                      <Link className="font-semibold text-[#126d47] hover:underline" href={`/dashboard/readings/${reading.id}`}>
                        {reading.accountNumber} · {reading.subscriberName}
                      </Link>
                    </td>
                    <td className="px-4 py-4 text-sm text-[#52655b]">{reading.routeName}</td>
                    <td className="px-4 py-4 text-sm text-[#52655b]">{reading.readingDate}</td>
                    <td className="px-4 py-4 text-sm tabular-nums">{reading.previousReading}</td>
                    <td className="px-4 py-4 text-sm tabular-nums">{reading.currentReading}</td>
                    <td className="px-4 py-4 text-sm font-semibold tabular-nums">{reading.consumptionKwh}</td>
                    <td className="px-4 py-4"><ReadingStatus status={reading.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 md:hidden">
            {data.items.map((reading) => (
              <article className="rounded border border-[#dce4de] bg-white p-4" key={reading.id}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-[#77857d]">{reading.accountNumber} · {reading.billingMonth.slice(0, 7)}</p>
                    <h2 className="mt-1 text-sm font-semibold">{reading.subscriberName}</h2>
                    <p className="mt-1 text-xs text-[#637168]">{reading.routeName} · {reading.readingDate}</p>
                  </div>
                  <ReadingStatus status={reading.status} />
                </div>
                <p className="mt-4 text-sm text-[#52655b]">
                  {reading.previousReading} → {reading.currentReading}
                  <span className="ml-2 font-semibold text-[#15251d]">({reading.consumptionKwh} kWh)</span>
                </p>
                <Link className="mt-3 inline-block text-sm font-semibold text-[#126d47]" href={`/dashboard/readings/${reading.id}`}>View details</Link>
              </article>
            ))}
          </div>
          <div className="mt-4 flex flex-col gap-3 rounded border border-[#dce4de] bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p aria-live="polite" className="text-sm text-[#637168]">
              {data.totalCount} reading{data.totalCount === 1 ? "" : "s"} · Page {data.page} of {data.totalPages}
            </p>
            <div className="flex gap-2">
              <button className="h-9 rounded border border-[#cbd4ce] px-3 text-sm font-semibold disabled:opacity-50" disabled={pending || data.page <= 1} onClick={() => load(data.page - 1)} type="button">Previous</button>
              <button className="h-9 rounded border border-[#cbd4ce] px-3 text-sm font-semibold disabled:opacity-50" disabled={pending || data.page >= data.totalPages} onClick={() => load(data.page + 1)} type="button">Next</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ReadingStatus({ status }: { status: "OK" | "FLAGGED" | "APPROVED" }) {
  const style = status === "OK"
    ? "bg-[#eaf4ed] text-[#126d47]"
    : status === "FLAGGED"
      ? "bg-[#fff2df] text-[#8a5a17]"
      : "bg-[#eaf0fb] text-[#315b96]";
  return <span className={`inline-flex rounded px-2 py-1 text-xs font-semibold ${style}`}>{status}</span>;
}
