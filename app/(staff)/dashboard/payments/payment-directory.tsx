"use client";

import { startTransition, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  findPayableBillsAction,
  listPaymentsAction,
  recordPaymentAction,
  type PaymentActionError,
} from "@/app/actions/payments";
import type {
  PaymentRegister,
  PayableBillOption,
} from "@/app/lib/payments/service";

const errorMessages: Record<PaymentActionError, string> = {
  INVALID_INPUT: "Check the payment details and try again.",
  FORBIDDEN: "You do not have permission to record this payment.",
  NOT_FOUND: "The selected bill or payment could not be found.",
  ALREADY_SETTLED: "This bill has no outstanding balance.",
  AMOUNT_EXCEEDS_BALANCE: "Payment exceeds the bill's outstanding balance.",
  INVALID_BALANCE_HISTORY: "This bill has inconsistent payment history. Contact an operator.",
  IDEMPOTENCY_CONFLICT: "This submission was already used. Check the register or refresh before retrying.",
  CONCURRENT_UPDATE: "The bill changed while recording the payment. Refresh and try again.",
  DATABASE_ERROR: "Could not complete the payment request. Try again.",
};

export function PaymentDirectory({ initialData }: { initialData: PaymentRegister }) {
  const router = useRouter();
  const [data, setData] = useState(initialData);
  const [search, setSearch] = useState("");
  const [billSearch, setBillSearch] = useState("");
  const [payableBills, setPayableBills] = useState<PayableBillOption[]>([]);
  const [selectedBillId, setSelectedBillId] = useState("");
  const [amount, setAmount] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyKey = useRef<string | null>(null);

  function loadPayments(page: number, nextSearch = search) {
    setPending(true);
    setError(null);
    startTransition(async () => {
      try {
        const result = await listPaymentsAction({ search: nextSearch, page });
        if (result.success) setData(result.data);
        else setError(errorMessages[result.error]);
      } catch (requestError) {
        console.error("[payments] Could not refresh payment history.", requestError);
        setError("Could not refresh payment history. Try again.");
      } finally {
        setPending(false);
      }
    });
  }

  function searchBills(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    startTransition(async () => {
      try {
        const result = await findPayableBillsAction({ search: billSearch });
        if (result.success) {
          setPayableBills(result.data);
          setSelectedBillId("");
        } else {
          setError(errorMessages[result.error]);
        }
      } catch (requestError) {
        console.error("[payments] Could not search payable bills.", requestError);
        setError("Could not search outstanding bills. Try again.");
      } finally {
        setPending(false);
      }
    });
  }

  function recordPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedBillId) {
      setError("Select an outstanding bill first.");
      return;
    }

    idempotencyKey.current ??= crypto.randomUUID();
    setPending(true);
    setError(null);
    startTransition(async () => {
      try {
        const result = await recordPaymentAction({
          clientUuid: idempotencyKey.current,
          billId: selectedBillId,
          amount,
        });
        if (result.success) {
          idempotencyKey.current = null;
          router.push(`/dashboard/payments/${result.data.id}`);
          router.refresh();
        } else {
          setError(errorMessages[result.error]);
        }
      } catch (requestError) {
        console.error("[payments] Could not record payment.", requestError);
        setError("Could not record the payment. Try again.");
      } finally {
        setPending(false);
      }
    });
  }

  const selectedBill = payableBills.find((bill) => bill.id === selectedBillId);

  return (
    <div className="space-y-6">
      <section aria-labelledby="record-payment-heading" className="rounded border border-[#dce4de] bg-white p-5 sm:p-7">
        <h2 className="text-lg font-semibold text-[#15251d]" id="record-payment-heading">Record a payment</h2>
        <p className="mt-1 text-sm text-[#637168]">Search by bill number, subscriber name, or account number.</p>
        <form className="mt-5 flex flex-col gap-3 sm:flex-row" onSubmit={searchBills}>
          <label className="sr-only" htmlFor="payable-bill-search">Search outstanding bills</label>
          <input
            className="h-11 min-w-0 flex-1 rounded border border-[#cbd4ce] px-3 text-sm"
            id="payable-bill-search"
            minLength={2}
            onChange={(event) => setBillSearch(event.target.value)}
            placeholder="Bill number, subscriber, or account"
            value={billSearch}
          />
          <button className="h-11 rounded bg-[#126d47] px-5 text-sm font-semibold text-white disabled:opacity-60" disabled={pending} type="submit">
            Find bills
          </button>
        </form>

        {payableBills.length > 0 && (
          <form className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px_auto]" onSubmit={recordPayment}>
            <div>
              <label className="sr-only" htmlFor="payment-bill">Outstanding bill</label>
              <select
                className="h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm"
                id="payment-bill"
                onChange={(event) => setSelectedBillId(event.target.value)}
                required
                value={selectedBillId}
              >
                <option value="">Select a bill</option>
                {payableBills.map((bill) => (
                  <option key={bill.id} value={bill.id}>
                    {bill.billNumber} · {bill.accountNumber} · {bill.subscriberName} · due {bill.outstanding}
                  </option>
                ))}
              </select>
              {selectedBill && (
                <p className="mt-2 text-xs text-[#637168]">
                  Remaining balance: <strong>{selectedBill.outstanding}</strong>
                </p>
              )}
            </div>
            <div>
              <label className="sr-only" htmlFor="payment-amount">Payment amount</label>
              <input
                className="h-11 w-full rounded border border-[#cbd4ce] px-3 text-sm"
                id="payment-amount"
                inputMode="decimal"
                min="0.01"
                onChange={(event) => setAmount(event.target.value)}
                placeholder="Amount"
                required
                step="0.01"
                type="number"
                value={amount}
              />
            </div>
            <button className="h-11 rounded bg-[#126d47] px-5 text-sm font-semibold text-white disabled:opacity-60" disabled={pending || !selectedBillId || !amount} type="submit">
              Record and issue receipt
            </button>
          </form>
        )}
        {billSearch.trim().length >= 2 && payableBills.length === 0 && (
          <p className="mt-4 text-sm text-[#77857d]">No outstanding bills found for this search.</p>
        )}
      </section>

      <section aria-labelledby="payment-history-heading" className="rounded border border-[#dce4de] bg-white p-5 sm:p-7">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-[#15251d]" id="payment-history-heading">Payment register</h2>
            <p className="mt-1 text-sm text-[#637168]">
              {data.totalCount} records · total collected {data.totalAmount}
            </p>
          </div>
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              loadPayments(1);
            }}
          >
            <label className="sr-only" htmlFor="payment-history-search">Search payments</label>
            <input
              className="h-10 min-w-0 rounded border border-[#cbd4ce] px-3 text-sm"
              id="payment-history-search"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Receipt or bill number"
              value={search}
            />
            <button className="h-10 rounded border border-[#cbd4ce] px-4 text-sm font-semibold text-[#34483d]" disabled={pending} type="submit">
              Search
            </button>
          </form>
        </div>

        {error && <p aria-live="polite" className="mt-4 rounded border border-[#edcbbf] bg-[#fff5ef] px-3 py-2.5 text-sm text-[#8d4633]" role="alert">{error}</p>}
        {pending && <p aria-live="polite" className="mt-3 text-sm text-[#637168]" role="status">Loading payments...</p>}

        {data.items.length === 0 ? (
          <p className="mt-6 rounded border border-dashed border-[#cfdad3] bg-[#f8faf8] px-6 py-10 text-center text-sm text-[#77857d]">
            No payment records found.
          </p>
        ) : (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead className="bg-[#eef3ef] text-[11px] font-bold tracking-[0.08em] text-[#627269]">
                <tr>
                  <th className="px-3 py-3">RECEIPT</th>
                  <th className="px-3 py-3">BILL / SUBSCRIBER</th>
                  <th className="px-3 py-3">MONTH</th>
                  <th className="px-3 py-3">AMOUNT</th>
                  <th className="px-3 py-3">RECEIVED</th>
                  <th className="px-3 py-3">RECORDED BY</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1ee]">
                {data.items.map((payment) => (
                  <tr key={payment.id}>
                    <td className="px-3 py-3 text-sm">
                      <Link className="font-semibold text-[#126d47] hover:underline" href={`/dashboard/payments/${payment.id}`}>
                        {payment.receiptNumber}
                      </Link>
                    </td>
                    <td className="px-3 py-3 text-sm">
                      <span className="font-semibold text-[#34483d]">
                        {payment.billNumber}
                      </span>
                      <p className="mt-1 text-xs text-[#77857d]">{payment.accountNumber} · {payment.subscriberName}</p>
                    </td>
                    <td className="px-3 py-3 text-sm">{payment.billingMonth}</td>
                    <td className="px-3 py-3 text-sm font-semibold tabular-nums">{payment.amount}</td>
                    <td className="px-3 py-3 text-sm">{formatDate(payment.receivedAt)}</td>
                    <td className="px-3 py-3 text-sm">{payment.receivedByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between">
            <button className="h-10 rounded border border-[#cbd4ce] px-4 text-sm disabled:opacity-50" disabled={pending || data.page <= 1} onClick={() => loadPayments(data.page - 1)} type="button">
              Previous
            </button>
            <span className="text-sm text-[#637168]">Page {data.page} of {data.totalPages}</span>
            <button className="h-10 rounded border border-[#cbd4ce] px-4 text-sm disabled:opacity-50" disabled={pending || data.page >= data.totalPages} onClick={() => loadPayments(data.page + 1)} type="button">
              Next
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function formatDate(value: string) {
  return value.replace("T", " ").slice(0, 16);
}
