import { io } from "next/cache";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { listPricesAction } from "@/app/actions/prices";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { PriceForm } from "./price-form";
import { TariffCreateForm } from "./tariff-create-form";

export default function PriceManagementPage() {
  return (
    <Suspense fallback={<PriceManagementLoading />}>
      <PriceManagementContent />
    </Suspense>
  );
}

async function PriceManagementContent() {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "tariffs:manage")) redirect("/unauthorized");

  const result = await listPricesAction();
  const activeTariff = result.tariffs?.find((tariff) => tariff.status === "LOCKED");

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <div className="mb-8">
        <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">OPERATOR PRICING</p>
        <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">Price Management</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[#637168]">
          Review and update electricity tariff values. Existing bills retain their snapshot values even when future prices change.
        </p>
      </div>

      {activeTariff && (
        <section className="mb-5 rounded border border-[#bcd5c5] bg-[#edf6f0] p-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-xs font-bold tracking-[0.12em] text-[#126d47]">CURRENT LOCKED TARIFF</p>
              <h2 className="mt-1 text-lg font-semibold text-[#15251d]">{activeTariff.billingMonth}</h2>
              <p className="mt-1 text-sm text-[#52655b]">
                {activeTariff.kwhRate} per kWh · fixed fee {activeTariff.fixedFee}
              </p>
            </div>
            <span className="w-fit rounded bg-white px-2 py-1 text-xs font-bold text-[#126d47]">
              LOCKED
            </span>
          </div>
          <div className="mt-4 overflow-x-auto rounded border border-[#d6e5db] bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#f4f8f5] text-xs text-[#637168]">
                <tr><th className="px-4 py-2.5">Amperage</th><th className="px-4 py-2.5">Monthly fixed price</th></tr>
              </thead>
              <tbody className="divide-y divide-[#edf1ee]">
                {activeTariff.ampPrices.map((price) => (
                  <tr key={price.id}>
                    <td className="px-4 py-3">{price.amperage}A</td>
                    <td className="px-4 py-3">{price.monthlyPrice}</td>
                  </tr>
                ))}
                {activeTariff.ampPrices.length === 0 && (
                  <tr><td className="px-4 py-3 text-[#77857d]" colSpan={2}>No amperage prices configured.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {!result.success ? (
        <div className="rounded border border-[#edcbbf] bg-[#fff5ef] px-4 py-3 text-sm text-[#8d4633]" role="alert">{result.error}</div>
      ) : (
        <>
          <TariffCreateForm />
          <section className="mt-8">
            <div className="mb-4">
              <h2 className="text-lg font-semibold text-[#15251d]">Tariff history</h2>
              <p className="mt-1 text-sm text-[#637168]">Draft tariffs may be edited. Locked tariffs and tariffs used by bills are preserved.</p>
            </div>
            {result.tariffs?.length ? (
              <div className="grid gap-5">
                {result.tariffs.map((tariff) => (
                  <PriceForm key={tariff.id} tariff={tariff} />
                ))}
              </div>
            ) : (
              <div className="rounded border border-dashed border-[#cfdad3] bg-[#f8faf8] px-6 py-10 text-center">
                <p className="text-sm font-semibold text-[#34483d]">No tariffs configured</p>
                <p className="mt-1 text-sm text-[#77857d]">Create a draft tariff for a billing month to begin.</p>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function PriceManagementLoading() {
  return (
    <div
      aria-label="Loading price management"
      aria-live="polite"
      className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10"
      role="status"
    >
      <div className="h-3 w-36 animate-pulse rounded bg-[#dde6df]" />
      <div className="mt-3 h-8 w-64 animate-pulse rounded bg-[#e7ece8]" />
      <div className="mt-8 h-48 animate-pulse rounded border border-[#dce4de] bg-white" />
    </div>
  );
}
