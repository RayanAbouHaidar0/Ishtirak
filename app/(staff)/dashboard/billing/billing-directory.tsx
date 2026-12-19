"use client";

import { startTransition, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  generateBillsAction,
  listBillsAction,
  previewBillsAction,
  type BillingActionError,
} from "@/app/actions/billing";
import type {
  BillPage,
  BillPreview,
  BillRouteOption,
} from "@/app/lib/billing/service";

type Filters = {
  search: string;
  routeId: string;
  billingMonth: string;
  status: string;
};

const errorMessages: Record<BillingActionError, string> = {
  INVALID_INPUT: "Check the billing month or filters and try again.",
  NO_LOCKED_TARIFF: "There is no locked tariff for that billing month.",
  MISSING_BILLING_DATA: "Resolve the billing issues shown below before generating bills.",
  ALREADY_GENERATED: "Bills already exist for this billing month. No additional bills were created.",
  NON_CHRONOLOGICAL_BILLING: "A later bill already exists for a subscriber. Generate bills in chronological order.",
  PAYMENT_EXCEEDS_BALANCE: "Recorded payments exceed the available bill balance. Review the payment ledger.",
  INVALID_BALANCE_HISTORY: "The bill has inconsistent payment or transfer records. Review its financial history.",
  AMOUNT_OVERFLOW: "A calculated amount exceeds the supported bill value. Review the tariff and account balance.",
  NOT_FOUND: "The bill could not be found.",
  CONCURRENT_GENERATION: "Another billing operation changed the records. Refresh the preview and try again.",
  DATABASE_ERROR: "The billing request could not be completed. Try again.",
};

const issueMessages = {
  MISSING_READING: "No meter reading exists for this billing month.",
  READING_NOT_BILLABLE: "The meter reading is flagged and cannot be billed.",
  MISSING_SUBSCRIPTION: "No fixed-amperage subscription is active on the first day of this month.",
  NON_CHRONOLOGICAL_BILLING: "A bill for a later month already exists.",
} as const;

export function BillingDirectory({
  initialPage,
  routes,
}: {
  initialPage: BillPage;
  routes: BillRouteOption[];
}) {
  const [data, setData] = useState(initialPage);
  const [filters, setFilters] = useState<Filters>({
    search: "",
    routeId: "",
    billingMonth: "",
    status: "ALL",
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function load(page: number, nextFilters = filters) {
    setPending(true);
    setError(null);
    startTransition(async () => {
      try {
        const result = await listBillsAction({ ...nextFilters, page });
        if (result.success) setData(result.data);
        else setError(errorMessages[result.error]);
      } catch (requestError) {
        console.error("[billing] Could not refresh the bill directory.", requestError);
        setError("Could not refresh bills. Try again.");
      } finally {
        setPending(false);
      }
    });
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    load(1);
  }

  function clearFilters() {
    const cleared = { search: "", routeId: "", billingMonth: "", status: "ALL" };
    setFilters(cleared);
    load(1, cleared);
  }

  return (
    <div>
      <BillGenerationPanel onGenerated={() => load(1)} />

      <section aria-label="Billing summary" className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard label="Total bills" value={String(data.summary.billCount)} />
        <SummaryCard label="Total billed" value={data.summary.billedAmount} hint="New charges, excluding transferred balances" />
        <SummaryCard label="Total collected" value={data.summary.collectedAmount} hint="Recorded payments against these bills" />
        <SummaryCard label="Outstanding balance" value={data.summary.outstandingBalance} hint="Source balances are removed when transferred" />
        <SummaryCard label="Paid bills" value={String(data.summary.paidBills)} />
        <SummaryCard label="Unpaid bills" value={String(data.summary.unpaidBills)} />
        <SummaryCard label="Partially paid" value={String(data.summary.partiallyPaidBills)} />
        <SummaryCard label="Transferred bills" value={String(data.summary.transferredBills)} />
      </section>

      <form
        className="mb-5 grid gap-3 rounded border border-[#dce4de] bg-white p-4 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1fr)_200px_180px_190px_auto_auto]"
        onSubmit={applyFilters}
      >
        <div>
          <label className="sr-only" htmlFor="bill-search">Search subscribers</label>
          <input
            className="h-11 w-full rounded border border-[#cbd4ce] px-3 text-sm outline-none focus:border-[#14734b]"
            id="bill-search"
            onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))}
            placeholder="Subscriber name or account number"
            type="search"
            value={filters.search}
          />
        </div>
        <div>
          <label className="sr-only" htmlFor="bill-route-filter">Filter by route</label>
          <select
            className="h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm"
            id="bill-route-filter"
            onChange={(event) => setFilters((current) => ({ ...current, routeId: event.target.value }))}
            value={filters.routeId}
          >
            <option value="">All routes</option>
            {routes.map((route) => <option key={route.id} value={route.id}>{route.name}</option>)}
          </select>
        </div>
        <div>
          <label className="sr-only" htmlFor="bill-month-filter">Filter by billing month</label>
          <input
            className="h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm"
            id="bill-month-filter"
            onChange={(event) => setFilters((current) => ({ ...current, billingMonth: event.target.value }))}
            type="month"
            value={filters.billingMonth}
          />
        </div>
        <div>
          <label className="sr-only" htmlFor="bill-status-filter">Filter by payment status</label>
          <select
            className="h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm"
            id="bill-status-filter"
            onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))}
            value={filters.status}
          >
            <option value="ALL">All payment statuses</option>
            <option value="UNPAID">Unpaid</option>
            <option value="PARTIALLY_PAID">Partially paid</option>
            <option value="PAID">Paid</option>
          </select>
        </div>
        <button className="h-11 rounded bg-[#126d47] px-4 text-sm font-semibold text-white disabled:opacity-60" disabled={pending} type="submit">
          Apply
        </button>
        <button className="h-11 rounded border border-[#dce4de] px-4 text-sm font-semibold text-[#52655b] disabled:opacity-60" disabled={pending} onClick={clearFilters} type="button">
          Clear
        </button>
      </form>

      {pending && <p aria-live="polite" className="mb-3 text-sm text-[#637168]" role="status">Loading bills...</p>}
      {error && <p aria-live="polite" className="mb-4 rounded border border-[#edcbbf] bg-[#fff5ef] px-3 py-2.5 text-sm text-[#8d4633]" role="alert">{error}</p>}

      {data.items.length === 0 ? (
        <div className="rounded border border-dashed border-[#cfdad3] bg-[#f8faf8] px-6 py-12 text-center">
          <p className="text-sm font-semibold text-[#34483d]">No bills found</p>
          <p className="mt-1 text-sm text-[#77857d]">
            {filters.search || filters.routeId || filters.billingMonth || filters.status !== "ALL"
              ? "Try changing or clearing the filters."
              : "Generated bills will appear here."}
          </p>
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded border border-[#dce4de] md:block">
            <table className="w-full border-collapse text-left">
              <thead className="bg-[#eef3ef] text-[11px] font-bold tracking-[0.08em] text-[#627269]">
                <tr>
                  <th className="px-4 py-3">BILL / MONTH</th>
                  <th className="px-4 py-3">ACCOUNT / SUBSCRIBER</th>
                  <th className="px-4 py-3">ROUTE</th>
                  <th className="px-4 py-3">NEW CHARGES</th>
                  <th className="px-4 py-3">PREVIOUS BALANCE</th>
                  <th className="px-4 py-3">TOTAL DUE</th>
                  <th className="px-4 py-3">PAID</th>
                  <th className="px-4 py-3">OUTSTANDING</th>
                  <th className="px-4 py-3">STATUS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1ee] bg-white">
                {data.items.map((bill) => (
                  <tr key={bill.id}>
                    <td className="px-4 py-4 text-sm">
                      <Link className="font-semibold text-[#126d47] hover:underline" href={`/dashboard/billing/${bill.id}`}>
                        {bill.billNumber}
                      </Link>
                      <p className="mt-1 text-xs text-[#77857d]">{bill.billingMonth}</p>
                    </td>
                    <td className="px-4 py-4 text-sm">
                      <p className="font-semibold">{bill.accountNumber} · {bill.subscriberName}</p>
                      <p className="mt-1 text-xs text-[#77857d]">{bill.planType?.replace("_", " ") ?? "Legacy bill"}</p>
                    </td>
                    <td className="px-4 py-4 text-sm text-[#52655b]">{bill.routeName}</td>
                    <td className="px-4 py-4 text-sm tabular-nums">{formatAmount(decimalSum(bill.energyAmount, bill.fixedMonthlyPrice))}</td>
                    <td className="px-4 py-4 text-sm tabular-nums">{formatAmount(bill.previousBalance)}</td>
                    <td className="px-4 py-4 text-sm font-semibold tabular-nums">{formatAmount(bill.totalDue)}</td>
                    <td className="px-4 py-4 text-sm tabular-nums">{formatAmount(bill.amountPaid)}</td>
                    <td className="px-4 py-4 text-sm tabular-nums">{formatAmount(bill.outstanding)}</td>
                    <td className="px-4 py-4">
                      <BillStatus status={bill.status} />
                      {bill.isSuperseded && <TransferBadge />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 md:hidden">
            {data.items.map((bill) => (
              <article className="rounded border border-[#dce4de] bg-white p-4" key={bill.id}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-[#77857d]">{bill.billNumber} · {bill.billingMonth}</p>
                    <h2 className="mt-1 text-sm font-semibold">{bill.accountNumber} · {bill.subscriberName}</h2>
                    <p className="mt-1 text-xs text-[#637168]">{bill.routeName}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <BillStatus status={bill.status} />
                    {bill.isSuperseded && <TransferBadge />}
                  </div>
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <Amount label="New charges" value={decimalSum(bill.energyAmount, bill.fixedMonthlyPrice)} />
                  <Amount label="Previous balance" value={bill.previousBalance} />
                  <Amount label="Total due" value={bill.totalDue} />
                  <Amount label="Outstanding" value={bill.outstanding} />
                </dl>
                <Link className="mt-4 inline-block text-sm font-semibold text-[#126d47]" href={`/dashboard/billing/${bill.id}`}>
                  View bill details
                </Link>
              </article>
            ))}
          </div>
          <div className="mt-4 flex flex-col gap-3 rounded border border-[#dce4de] bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p aria-live="polite" className="text-sm text-[#637168]">
              {data.totalCount} bill{data.totalCount === 1 ? "" : "s"} · Page {data.page} of {data.totalPages}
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

function BillGenerationPanel({ onGenerated }: { onGenerated: () => void }) {
  const [billingMonth, setBillingMonth] = useState("");
  const [preview, setPreview] = useState<BillPreview | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function updateMonth(value: string) {
    setBillingMonth(value);
    setPreview(null);
    setError(null);
    setSuccess(null);
  }

  async function loadPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await previewBillsAction({ billingMonth });
      if (result.success) setPreview(result.data);
      else {
        setPreview(null);
        setError(errorMessages[result.error]);
      }
    } catch (requestError) {
      console.error("[billing] Could not preview monthly bills.", requestError);
      setError("Could not preview bills. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function generate() {
    if (!preview?.canGenerate || preview.lines.length === 0) return;
    setPending(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await generateBillsAction({ billingMonth });
      if (!result.success) {
        setError(errorMessages[result.error]);
        if (result.issues) {
          setPreview((current) => current
            ? { ...current, issues: result.issues ?? [], canGenerate: false }
            : current);
        } else setPreview(null);
        return;
      }
      setSuccess(
        `Generated ${result.data.generatedCount} bill${result.data.generatedCount === 1 ? "" : "s"} for ${result.data.billingMonth}. ` +
        `${result.data.transferredAmount} in outstanding balances transferred.`
      );
      setPreview(null);
      onGenerated();
    } catch (requestError) {
      console.error("[billing] Could not generate monthly bills.", requestError);
      setError("Could not generate bills. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="generate-bills-heading" className="mb-6 rounded border border-[#dce4de] bg-white p-4 sm:p-5">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-[#15251d]" id="generate-bills-heading">Generate monthly bills</h2>
        <p className="mt-1 text-sm text-[#637168]">
          Preview the month’s charges and balance transfers before creating the batch.
        </p>
      </div>
      <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={loadPreview}>
        <div>
          <label className="mb-1 block text-xs font-bold tracking-wide text-[#637168]" htmlFor="bill-generation-month">BILLING MONTH</label>
          <input
            className="h-11 rounded border border-[#cbd4ce] bg-white px-3 text-sm"
            id="bill-generation-month"
            onChange={(event) => updateMonth(event.target.value)}
            required
            type="month"
            value={billingMonth}
          />
        </div>
        <button className="h-11 rounded border border-[#126d47] px-4 text-sm font-semibold text-[#126d47] disabled:opacity-60" disabled={pending || !billingMonth} type="submit">
          {pending ? "Please wait..." : "Preview bills"}
        </button>
        {preview?.canGenerate && preview.lines.length > 0 && (
          <button className="h-11 rounded bg-[#126d47] px-4 text-sm font-semibold text-white disabled:opacity-60" disabled={pending} onClick={generate} type="button">
            Generate {preview.lines.length} bills
          </button>
        )}
      </form>

      {error && <p aria-live="polite" className="mt-4 rounded border border-[#edcbbf] bg-[#fff5ef] px-3 py-2.5 text-sm text-[#8d4633]" role="alert">{error}</p>}
      {success && <p aria-live="polite" className="mt-4 rounded border border-[#bdd8c7] bg-[#eef7f1] px-3 py-2.5 text-sm text-[#126d47]" role="status">{success}</p>}

      {preview && (
        <div className="mt-5 border-t border-[#edf1ee] pt-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3 className="font-semibold text-[#15251d]">Preview · {preview.billingMonth}</h3>
              <p className="mt-1 text-sm text-[#637168]">Locked tariff: {preview.tariffMonth}</p>
            </div>
            <p className="text-sm font-semibold text-[#34483d]">
              {preview.totals.billCount} bills · {preview.totals.totalDue} total due
            </p>
          </div>

          {preview.issues.length > 0 && (
            <div aria-live="polite" className="mt-4 rounded border border-[#edcbbf] bg-[#fff5ef] p-4 text-sm text-[#8d4633]" role="alert">
              <p className="font-semibold">Generation blocked until all required data is available:</p>
              <ul className="mt-2 list-inside list-disc space-y-1">
                {preview.issues.map((issue) => (
                  <li key={`${issue.subscriberId}-${issue.code}`}>
                    {issue.accountNumber} · {issue.subscriberName}: {issueMessages[issue.code]}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {preview.existingBillCount > 0 && (
            <p aria-live="polite" className="mt-4 rounded border border-[#edcbbf] bg-[#fff5ef] p-4 text-sm text-[#8d4633]" role="alert">
              {preview.existingBillCount} bill{preview.existingBillCount === 1 ? "" : "s"} already exist for this month. The batch cannot be generated again.
            </p>
          )}
          {preview.lines.length === 0 && preview.issues.length === 0 && (
            <p className="mt-4 text-sm text-[#637168]">No bills are eligible for this month.</p>
          )}
          {preview.lines.length > 0 && (
            <div className="mt-4 overflow-x-auto rounded border border-[#dce4de]">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#eef3ef] text-xs text-[#627269]">
                  <tr>
                    <th className="px-3 py-2.5">Account / subscriber</th>
                    <th className="px-3 py-2.5">Plan / usage</th>
                    <th className="px-3 py-2.5">Current charges</th>
                    <th className="px-3 py-2.5">Previous balance</th>
                    <th className="px-3 py-2.5">Total due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf1ee]">
                  {preview.lines.map((line) => (
                    <tr key={line.subscriberId}>
                      <td className="px-3 py-3">{line.accountNumber} · {line.subscriberName}</td>
                      <td className="px-3 py-3">{line.planType === "METERED" ? `${line.consumptionKwh} kWh` : `${line.amperage}A`}</td>
                      <td className="px-3 py-3 tabular-nums">{decimalSum(line.energyAmount, line.fixedMonthlyPrice)}</td>
                      <td className="px-3 py-3 tabular-nums">{line.previousBalance}</td>
                      <td className="px-3 py-3 font-semibold tabular-nums">{line.totalDue}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-[#dce4de] bg-[#f8faf8] font-semibold">
                  <tr>
                    <td className="px-3 py-3" colSpan={2}>Totals</td>
                    <td className="px-3 py-3 tabular-nums">{decimalSum(preview.totals.energyAmount, preview.totals.fixedMonthlyPrice)}</td>
                    <td className="px-3 py-3 tabular-nums">{preview.totals.previousBalance}</td>
                    <td className="px-3 py-3 tabular-nums">{preview.totals.totalDue}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function SummaryCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <article className="rounded border border-[#dce4de] bg-white p-4">
      <p className="text-xs font-bold uppercase text-[#7a8980]">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-[#15251d]">{value}</p>
      {hint && <p className="mt-1 text-xs text-[#77857d]">{hint}</p>}
    </article>
  );
}

function Amount({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-[#77857d]">{label}</dt>
      <dd className="mt-1 font-semibold tabular-nums">{formatAmount(value)}</dd>
    </div>
  );
}

function BillStatus({ status }: { status: BillPage["items"][number]["status"] }) {
  const style = status === "PAID"
    ? "bg-[#eaf4ed] text-[#126d47]"
    : status === "PARTIALLY_PAID"
      ? "bg-[#fff2df] text-[#8a5a17]"
      : "bg-[#f3f5f3] text-[#52655b]";
  const label = status === "PARTIALLY_PAID" ? "Partially paid" : status.toLowerCase();
  return <span className={`inline-flex rounded px-2 py-1 text-xs font-semibold ${style}`}>{label}</span>;
}

function TransferBadge() {
  return <span className="mt-1 inline-flex rounded bg-[#eaf0fb] px-2 py-1 text-xs font-semibold text-[#315b96]">Transferred</span>;
}

function decimalSum(first: string, second: string): string {
  const firstCents = toCents(first);
  const secondCents = toCents(second);
  return `${(firstCents + secondCents) / 100}.${String((firstCents + secondCents) % 100).padStart(2, "0")}`;
}

function toCents(value: string): number {
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number((fraction + "00").slice(0, 2));
}

function formatAmount(value: string): string {
  return value;
}
