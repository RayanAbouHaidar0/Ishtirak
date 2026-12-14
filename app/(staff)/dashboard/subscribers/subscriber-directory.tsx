"use client";

import { startTransition, useState, type FormEvent } from "react";
import {
  listSubscribersAction,
  type SubscriberActionError,
} from "@/app/actions/subscribers";
import type {
  SubscriberListItem,
  SubscriberPage,
  SubscriberRouteOption,
} from "@/app/lib/subscribers/service";
import { SubscriberStatusBadge } from "./subscriber-status-badge";

type SubscriberFilters = {
  search: string;
  routeId: string;
  status: "ALL" | "ACTIVE" | "INACTIVE";
};

const errorMessages: Record<SubscriberActionError, string> = {
  INVALID_INPUT: "Check the filters and try again.",
  NOT_FOUND: "The subscriber could not be found.",
  ROUTE_NOT_FOUND: "The selected route is no longer available.",
  DUPLICATE_ACCOUNT_NUMBER: "That account number is already in use.",
  UNCHANGED: "The subscriber already has that status.",
  ROUTE_POSITION_EXHAUSTED: "The selected route cannot accept another subscriber.",
  CONCURRENT_CHANGE: "The subscriber list changed. Refresh and try again.",
  DATABASE_ERROR: "Could not load subscribers. Try again.",
};

export function SubscriberDirectory({
  initialPage,
  routes,
}: {
  initialPage: SubscriberPage;
  routes: SubscriberRouteOption[];
}) {
  const [data, setData] = useState(initialPage);
  const [filters, setFilters] = useState<SubscriberFilters>({
    search: "",
    routeId: "",
    status: "ALL",
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function load(page: number, nextFilters = filters) {
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await listSubscribersAction({
        ...nextFilters,
        page,
      });
      if (result.success) {
        setData(result.data);
      } else {
        setError(errorMessages[result.error]);
      }
      setPending(false);
    });
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    load(1);
  }

  function clearFilters() {
    const cleared: SubscriberFilters = {
      search: "",
      routeId: "",
      status: "ALL",
    };
    setFilters(cleared);
    load(1, cleared);
  }

  const hasSubscribers = data.totalCount > 0;

  return (
    <div>
      <form
        className="mb-5 grid gap-3 rounded border border-[#dce4de] bg-white p-4 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1fr)_200px_160px_auto_auto]"
        onSubmit={applyFilters}
      >
        <div>
          <label className="sr-only" htmlFor="subscriber-search">
            Search subscribers
          </label>
          <input
            className="h-11 w-full rounded border border-[#cbd4ce] px-3 text-sm outline-none focus:border-[#14734b] focus:ring-2 focus:ring-[#14734b]/10"
            id="subscriber-search"
            onChange={(event) =>
              setFilters((current) => ({ ...current, search: event.target.value }))
            }
            placeholder="Name, account number, or phone"
            type="search"
            value={filters.search}
          />
        </div>
        <div>
          <label className="sr-only" htmlFor="subscriber-route-filter">
            Filter by route
          </label>
          <select
            className="h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm outline-none focus:border-[#14734b]"
            id="subscriber-route-filter"
            onChange={(event) =>
              setFilters((current) => ({ ...current, routeId: event.target.value }))
            }
            value={filters.routeId}
          >
            <option value="">All routes</option>
            {routes.map((route) => (
              <option key={route.id} value={route.id}>
                {route.name}{route.active ? "" : " (Inactive)"}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="sr-only" htmlFor="subscriber-status-filter">
            Filter by status
          </label>
          <select
            className="h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm outline-none focus:border-[#14734b]"
            id="subscriber-status-filter"
            onChange={(event) => {
              const status = event.target.value;
              if (status === "ALL" || status === "ACTIVE" || status === "INACTIVE") {
                setFilters((current) => ({ ...current, status }));
              }
            }}
            value={filters.status}
          >
            <option value="ALL">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </div>
        <button
          className="h-11 rounded bg-[#126d47] px-4 text-sm font-semibold text-white hover:bg-[#0e5c3b] disabled:opacity-60"
          disabled={pending}
          type="submit"
        >
          Apply filters
        </button>
        <button
          className="h-11 rounded border border-[#dce4de] px-4 text-sm font-semibold text-[#52655b] disabled:opacity-60"
          disabled={pending}
          onClick={clearFilters}
          type="button"
        >
          Clear
        </button>
      </form>

      {pending && (
        <p aria-live="polite" className="mb-3 text-sm text-[#637168]" role="status">
          Loading subscribers...
        </p>
      )}
      {error && (
        <p aria-live="polite" className="mb-4 rounded border border-[#edcbbf] bg-[#fff5ef] px-3 py-2.5 text-sm text-[#8d4633]" role="alert">
          {error}
        </p>
      )}

      {!hasSubscribers ? (
        <div className="rounded border border-dashed border-[#cfdad3] bg-[#f8faf8] px-6 py-12 text-center">
          <p className="text-sm font-semibold text-[#34483d]">No subscribers found</p>
          <p className="mt-1 text-sm text-[#77857d]">
            {filters.search || filters.routeId || filters.status !== "ALL"
              ? "Try changing or clearing the filters."
              : "Add a subscriber to begin building the directory."}
          </p>
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded border border-[#dce4de] md:block">
            <table className="w-full border-collapse text-left">
              <thead className="bg-[#eef3ef] text-[11px] font-bold tracking-[0.08em] text-[#627269]">
                <tr>
                  <th className="px-4 py-3">ACCOUNT</th>
                  <th className="px-4 py-3">SUBSCRIBER</th>
                  <th className="px-4 py-3">PHONE</th>
                  <th className="px-4 py-3">ADDRESS</th>
                  <th className="px-4 py-3">ROUTE</th>
                  <th className="px-4 py-3">STATUS</th>
                  <th className="px-4 py-3">ACTIONS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1ee] bg-white">
                {data.items.map((subscriber) => (
                  <SubscriberRow key={subscriber.id} subscriber={subscriber} />
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-3 md:hidden">
            {data.items.map((subscriber) => (
              <SubscriberCard key={subscriber.id} subscriber={subscriber} />
            ))}
          </div>

          <div className="mt-4 flex flex-col gap-3 rounded border border-[#dce4de] bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p aria-live="polite" className="text-sm text-[#637168]">
              {data.totalCount} subscriber{data.totalCount === 1 ? "" : "s"} - Page {data.page} of {data.totalPages}
            </p>
            <div className="flex gap-2">
              <button
                className="h-9 rounded border border-[#cbd4ce] px-3 text-sm font-semibold text-[#34483d] disabled:opacity-50"
                disabled={pending || data.page <= 1}
                onClick={() => load(data.page - 1)}
                type="button"
              >
                Previous
              </button>
              <button
                className="h-9 rounded border border-[#cbd4ce] px-3 text-sm font-semibold text-[#34483d] disabled:opacity-50"
                disabled={pending || data.page >= data.totalPages}
                onClick={() => load(data.page + 1)}
                type="button"
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function SubscriberRow({ subscriber }: { subscriber: SubscriberListItem }) {
  return (
    <tr>
      <td className="px-4 py-4 text-sm font-semibold text-[#1b2d22]">{subscriber.accountNumber}</td>
      <td className="px-4 py-4 text-sm text-[#34483d]">{subscriber.name}</td>
      <td className="px-4 py-4 text-sm text-[#52655b]">{subscriber.phone ?? "-"}</td>
      <td className="max-w-56 truncate px-4 py-4 text-sm text-[#52655b]" title={subscriber.address ?? undefined}>{subscriber.address ?? "-"}</td>
      <td className="px-4 py-4 text-sm text-[#52655b]">{subscriber.routeName}</td>
      <td className="px-4 py-4"><SubscriberStatusBadge status={subscriber.status} /></td>
      <td className="px-4 py-4">
        <div className="flex gap-3 text-sm font-semibold">
          <a className="text-[#126d47] hover:underline" href={`/dashboard/subscribers/${subscriber.id}`}>View</a>
          <a className="text-[#52655b] hover:underline" href={`/dashboard/subscribers/${subscriber.id}/edit`}>Edit</a>
        </div>
      </td>
    </tr>
  );
}

function SubscriberCard({ subscriber }: { subscriber: SubscriberListItem }) {
  return (
    <article className="rounded border border-[#dce4de] bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-wide text-[#77857d]">{subscriber.accountNumber}</p>
          <h2 className="mt-1 truncate text-sm font-semibold text-[#1b2d22]">{subscriber.name}</h2>
        </div>
        <SubscriberStatusBadge status={subscriber.status} />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
        <SubscriberDetail label="Phone" value={subscriber.phone} />
        <SubscriberDetail label="Route" value={subscriber.routeName} />
        <SubscriberDetail label="Address" value={subscriber.address} />
      </dl>
      <div className="mt-4 flex gap-4 border-t border-[#edf1ee] pt-3 text-sm font-semibold">
        <a className="text-[#126d47]" href={`/dashboard/subscribers/${subscriber.id}`}>View details</a>
        <a className="text-[#52655b]" href={`/dashboard/subscribers/${subscriber.id}/edit`}>Edit</a>
      </div>
    </article>
  );
}

function SubscriberDetail({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="font-bold text-[#839087]">{label}</dt>
      <dd className="mt-1 truncate text-[#52655b]">{value ?? "Not provided"}</dd>
    </div>
  );
}

