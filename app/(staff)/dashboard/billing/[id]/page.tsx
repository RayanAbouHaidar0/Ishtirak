import { Suspense } from "react";
import { io } from "next/cache";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { hasPermission } from "@/app/lib/auth/permissions";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { prisma } from "@/app/lib/prisma";
import { getBill } from "@/app/lib/billing/service";
import { billIdSchema } from "@/app/lib/billing/validation";

export default function BillDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<BillDetailsLoading />}>
      <BillDetailsContent params={params} />
    </Suspense>
  );
}

async function BillDetailsContent({ params }: { params: Promise<{ id: string }> }) {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "bills:manage")) redirect("/unauthorized");

  const { id } = await params;
  const parsed = billIdSchema.safeParse({ id });
  if (!parsed.success) notFound();

  let bill;
  try {
    bill = await getBill(prisma, parsed.data.id);
  } catch (error) {
    console.error("[billing] Could not load bill details.", error);
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
        <p aria-live="polite" className="rounded border border-[#edcbbf] bg-[#fff5ef] px-4 py-3 text-sm text-[#8d4633]" role="alert">
          Could not load bill details. Refresh the page to try again.
        </p>
      </div>
    );
  }
  if (!bill) notFound();

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <Link className="text-sm font-semibold text-[#126d47] hover:underline" href="/dashboard/billing">
        Back to billing
      </Link>
      <div className="mb-7 mt-5">
        <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">BILL HISTORY</p>
        <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">{bill.billNumber}</h1>
        <p className="mt-2 text-sm text-[#637168]">
          {bill.accountNumber} · {bill.subscriberName} · {bill.routeName}
          {bill.phone ? ` · ${bill.phone}` : ""}
        </p>
      </div>

      <section aria-labelledby="bill-snapshot-heading" className="rounded border border-[#dce4de] bg-white p-5 sm:p-7">
        <h2 className="border-b border-[#edf1ee] pb-4 text-base font-semibold text-[#15251d]" id="bill-snapshot-heading">
          Bill snapshot
        </h2>
        <dl className="mt-5 grid gap-x-8 gap-y-6 sm:grid-cols-2">
          <Detail label="Bill number" value={bill.billNumber} />
          <Detail label="Billing month" value={bill.billingMonth} />
          <Detail label="Plan" value={bill.planType?.replace("_", " ") ?? "Legacy bill"} />
          <Detail label="Generation date" value={new Date(bill.issuedAt).toLocaleString()} />
          <Detail label="Previous meter reading" value={bill.previousReading?.toLocaleString() ?? "Not applicable"} />
          <Detail label="Current meter reading" value={bill.currentReading?.toLocaleString() ?? "Not applicable"} />
          <Detail label="Consumed kWh" value={bill.consumptionKwh?.toLocaleString() ?? "Not applicable"} />
          <Detail
            label="Price per kWh"
            value={bill.planType === "METERED" ? bill.kwhRate ?? "Not applicable" : "Not applicable"}
          />
          <Detail label="Energy amount" value={bill.energyAmount} />
          <Detail label="Amperage" value={bill.amperage === null ? "Not applicable" : `${bill.amperage}A`} />
          <Detail label="Fixed monthly amperage price" value={bill.fixedMonthlyPrice} />
          <Detail label="Tariff month" value={bill.tariffMonth} />
        </dl>
        <div className="mt-7 border-t border-[#edf1ee] pt-5">
          <h3 className="font-semibold text-[#15251d]">Account balance</h3>
          {bill.isSuperseded && (
            <p className="mt-3 rounded bg-[#eaf0fb] px-3 py-2 text-sm font-semibold text-[#315b96]">
              This invoice has been superseded by a balance transfer. Its payment status still reflects recorded payments.
            </p>
          )}
          <dl className="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2">
            <Detail label="Previous balance transferred in" value={bill.previousBalance} />
            <Detail label="Total due" value={bill.totalDue} />
            <Detail label="Amount paid" value={bill.amountPaid} />
            <Detail label="Remaining balance" value={bill.outstanding} />
            <Detail label="Payment status" value={statusLabel(bill.status)} />
          </dl>
        </div>
        {bill.transfersIn.length > 0 && (
          <TransferList title="Balances transferred into this bill" transfers={bill.transfersIn} />
        )}
        {bill.transfersOut.length > 0 && (
          <TransferList title="Balance transferred from this bill" transfers={bill.transfersOut} />
        )}
        <p className="mt-6 border-t border-[#edf1ee] pt-4 text-xs text-[#77857d]">
          The bill’s readings, tariff values, subscriber identity, and charges are stored as historical snapshots.
          Transferred balances remain traceable through the transfer ledger.
        </p>
      </section>

      <section aria-labelledby="bill-payments-heading" className="mt-6 rounded border border-[#dce4de] bg-white p-5 sm:p-7">
        <h2 className="border-b border-[#edf1ee] pb-4 text-base font-semibold text-[#15251d]" id="bill-payments-heading">
          Recorded payments
        </h2>
        {bill.payments.length === 0 ? (
          <p className="pt-4 text-sm text-[#77857d]">No payment records are attached to this bill.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-[#637168]">
                <tr>
                  <th className="px-3 py-2">RECEIPT</th>
                  <th className="px-3 py-2">AMOUNT</th>
                  <th className="px-3 py-2">RECEIVED</th>
                  <th className="px-3 py-2">RECORDED BY</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1ee]">
                {bill.payments.map((payment) => (
                  <tr key={payment.id}>
                    <td className="px-3 py-3">{payment.receiptNumber}</td>
                    <td className="px-3 py-3 tabular-nums">{payment.amount}</td>
                    <td className="px-3 py-3">{new Date(payment.receivedAt).toLocaleString()}</td>
                    <td className="px-3 py-3">{payment.receivedByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function TransferList({
  title,
  transfers,
}: {
  title: string;
  transfers: Array<{ id: string; billNumber: string; billingMonth: string; amount: string; createdAt: string }>;
}) {
  return (
    <section aria-label={title} className="mt-6 rounded border border-[#dce4de] bg-[#f8faf8] p-4">
      <h3 className="text-sm font-semibold text-[#34483d]">{title}</h3>
      <ul className="mt-3 space-y-2 text-sm text-[#52655b]">
        {transfers.map((transfer) => (
          <li className="flex flex-col justify-between gap-1 sm:flex-row" key={transfer.id}>
            <span>{transfer.billNumber} · {transfer.billingMonth} · {new Date(transfer.createdAt).toLocaleDateString()}</span>
            <span className="font-semibold tabular-nums">{transfer.amount}</span>
          </li>
        ))}
      </ul>
    </section>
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

function BillDetailsLoading() {
  return (
    <div aria-label="Loading bill details" className="mx-auto max-w-5xl animate-pulse px-4 py-10 sm:px-6 lg:px-10" role="status">
      <div className="h-8 w-56 rounded bg-[#dde6df]" />
      <div className="mt-6 h-80 rounded border border-[#dce4de] bg-white" />
    </div>
  );
}

function statusLabel(status: string) {
  if (status === "PARTIALLY_PAID") return "Partially paid";
  return status === "PAID" ? "Paid" : "Unpaid";
}
