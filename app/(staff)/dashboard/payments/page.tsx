import { Suspense } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { prisma } from "@/app/lib/prisma";
import { listPayments } from "@/app/lib/payments/service";
import { PaymentDirectory } from "./payment-directory";

export default function PaymentsPage() {
  return (
    <Suspense fallback={<PaymentsLoading />}>
      <PaymentsPageContent />
    </Suspense>
  );
}

async function PaymentsPageContent() {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "payments:create")) redirect("/unauthorized");

  let initialData = null;
  let loadFailed = false;
  try {
    initialData = await listPayments(prisma, { search: "", page: 1 });
  } catch (error) {
    console.error("[payments] Could not load the payment dashboard.", error);
    loadFailed = true;
  }

  if (loadFailed || !initialData) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
        <h1 className="text-3xl font-semibold text-[#15251d]">Payment Management</h1>
        <p aria-live="polite" className="mt-6 rounded border border-[#edcbbf] bg-[#fff5ef] px-4 py-3 text-sm text-[#8d4633]" role="alert">
          Could not load payment data. Refresh the page to try again.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <div className="mb-7">
        <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">FINANCIAL OPERATIONS</p>
        <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">Payment Management</h1>
        <p className="mt-2 text-sm text-[#637168]">
          Record payments against outstanding bills and review the issued receipt register.
        </p>
      </div>
      <PaymentDirectory initialData={initialData} />
    </div>
  );
}

function PaymentsLoading() {
  return (
    <div
      aria-label="Loading payments"
      className="mx-auto max-w-7xl animate-pulse px-4 py-8 sm:px-6 lg:px-10 lg:py-10"
      role="status"
    >
      <div className="h-8 w-64 rounded bg-[#dde6df]" />
      <div className="mt-6 h-48 rounded border border-[#dce4de] bg-white" />
      <div className="mt-5 h-64 rounded border border-[#dce4de] bg-white" />
    </div>
  );
}
