import { Suspense } from "react";
import { io } from "next/cache";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { prisma } from "@/app/lib/prisma";
import { getPaymentReceipt } from "@/app/lib/payments/service";
import { paymentIdSchema } from "@/app/lib/payments/validation";
import { PrintButton } from "./print-button";

export default function PaymentReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<ReceiptLoading />}>
      <PaymentReceiptContent params={params} />
    </Suspense>
  );
}

async function PaymentReceiptContent({ params }: { params: Promise<{ id: string }> }) {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "receipts:issue")) redirect("/unauthorized");

  const { id } = await params;
  const parsedId = paymentIdSchema.safeParse({ id });
  if (!parsedId.success) notFound();
  const receipt = await getPaymentReceipt(prisma, parsedId.data.id);
  if (!receipt) notFound();

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <Link className="text-sm font-semibold text-[#126d47] hover:underline" href="/dashboard/payments">
        Back to Payment Management
      </Link>
      <section className="mt-5 rounded border border-[#dce4de] bg-white p-5 sm:p-8">
        <div className="flex flex-col gap-4 border-b border-[#edf1ee] pb-5 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">PAYMENT RECEIPT</p>
            <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">{receipt.receiptNumber}</h1>
          </div>
          <PrintButton />
        </div>

        <dl className="mt-6 grid gap-5 sm:grid-cols-2">
          <Detail label="Subscriber" value={`${receipt.accountNumber} · ${receipt.subscriberName}`} />
          <Detail label="Bill number" value={receipt.billNumber} />
          <Detail label="Billing month" value={receipt.billingMonth} />
          <Detail label="Payment received" value={formatDate(receipt.receivedAt)} />
          <Detail label="Amount received" value={receipt.amount} />
          <Detail label="Recorded by" value={receipt.receivedByName} />
          <Detail label="Bill total" value={receipt.totalDue} />
          <Detail label="Total paid" value={receipt.amountPaidForBill} />
          <Detail label="Remaining balance" value={receipt.outstanding} />
        </dl>

        <p className="mt-8 border-t border-[#edf1ee] pt-4 text-xs leading-5 text-[#77857d]">
          This receipt represents an immutable payment record. Contact an operator to resolve any correction.
        </p>
      </section>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-[#77857d]">{label}</dt>
      <dd className="mt-1 text-sm font-medium text-[#15251d]">{value}</dd>
    </div>
  );
}

function formatDate(value: string) {
  return value.replace("T", " ").slice(0, 16);
}

function ReceiptLoading() {
  return (
    <div aria-label="Loading receipt" className="mx-auto max-w-3xl animate-pulse px-4 py-8 sm:px-6 lg:px-10" role="status">
      <div className="h-8 w-64 rounded bg-[#dde6df]" />
      <div className="mt-5 h-96 rounded border border-[#dce4de] bg-white" />
    </div>
  );
}
