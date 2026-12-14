"use client";

import { startTransition, useState } from "react";
import { useRouter } from "next/navigation";
import type { PriceListItem } from "@/app/actions/prices";
import { activateTariffAction, updateDraftTariffAction } from "@/app/actions/prices";

export function PriceForm({
  tariff,
}: {
  tariff: PriceListItem;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(tariff.status);
  const [billingMonth, setBillingMonth] = useState(tariff.billingMonth);
  const [kwhRate, setKwhRate] = useState(tariff.kwhRate);
  const [fixedFee, setFixedFee] = useState(tariff.fixedFee);
  const [ampPrices, setAmpPrices] = useState(tariff.ampPrices);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmActivation, setConfirmActivation] = useState(false);

  function cancelChanges() {
    setBillingMonth(tariff.billingMonth);
    setKwhRate(tariff.kwhRate);
    setFixedFee(tariff.fixedFee);
    setAmpPrices(tariff.ampPrices);
    setMessage(null);
    setError(null);
  }

  function saveChanges() {
    setPending(true);
    setMessage(null);
    setError(null);

    startTransition(async () => {
      const result = await updateDraftTariffAction({
        tariffId: tariff.id,
        billingMonth,
        kwhRate,
        fixedFee,
        ampPrices: ampPrices.map((price) => ({
          amperage: price.amperage,
          monthlyPrice: price.monthlyPrice,
        })),
      });

      if (result.success) {
        setMessage("Prices updated successfully.");
        router.refresh();
      } else {
        setError(result.error);
      }
      setPending(false);
    });
  }

  function activateTariff() {
    setPending(true);
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await activateTariffAction({ tariffId: tariff.id });
      if (result.success) {
        setMessage(result.message);
        setStatus("LOCKED");
        setConfirmActivation(false);
        router.refresh();
      } else {
        setError(result.error);
      }
      setPending(false);
    });
  }

  const editable = status === "DRAFT" && tariff.billCount === 0;
  const inputClass = "h-11 w-full rounded border border-[#cbd4ce] px-3 text-sm outline-none focus:border-[#14734b] disabled:bg-[#f3f6f3] disabled:text-[#77857d]";

  return (
    <section className="rounded border border-[#dce4de] bg-white p-5 sm:p-6">
      <div className="flex flex-col gap-2 border-b border-[#edf1ee] pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-bold tracking-[0.12em] text-[#14734b]">
            BILLING MONTH
          </p>
          <h2 className="mt-1 text-lg font-semibold text-[#15251d]">
            {tariff.billingMonth}
          </h2>
        </div>
        <span className={`w-fit rounded px-2 py-1 text-xs font-bold ${status === "LOCKED" ? "bg-[#edf1ee] text-[#52655b]" : "bg-[#fff4d8] text-[#80631c]"}`}>
          {status === "LOCKED" ? "ACTIVE · LOCKED" : "DRAFT"}
        </span>
      </div>

      {message && <p aria-live="polite" className="mt-4 rounded border border-[#bdd8c7] bg-[#eef7f1] px-3 py-2.5 text-sm text-[#126d47]" role="status">{message}</p>}
      {error && <p aria-live="polite" className="mt-4 rounded border border-[#edcbbf] bg-[#fff5ef] px-3 py-2.5 text-sm text-[#8d4633]" role="alert">{error}</p>}

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-2 block text-sm font-semibold text-[#34483d]" htmlFor={`month-${tariff.id}`}>
            Billing month
          </label>
          <input
            className={inputClass}
            disabled={!editable}
            id={`month-${tariff.id}`}
            onChange={(event) => setBillingMonth(event.target.value)}
            type="month"
            value={billingMonth}
          />
        </div>
        <div>
          <label className="mb-2 block text-sm font-semibold text-[#34483d]" htmlFor={`kwh-${tariff.id}`}>
            kWh rate
          </label>
          <input
            className={inputClass}
            disabled={!editable}
            id={`kwh-${tariff.id}`}
            inputMode="decimal"
            onChange={(event) => setKwhRate(event.target.value)}
            value={kwhRate}
          />
        </div>
        <div>
          <label className="mb-2 block text-sm font-semibold text-[#34483d]" htmlFor={`fixed-${tariff.id}`}>
            Fixed fee
          </label>
          <input
            className={inputClass}
            disabled={!editable}
            id={`fixed-${tariff.id}`}
            inputMode="decimal"
            onChange={(event) => setFixedFee(event.target.value)}
            value={fixedFee}
          />
        </div>
      </div>

      <div className="mt-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[#34483d]">Fixed-amperage prices</h3>
          {editable && (
            <button
              className="h-9 rounded border border-[#cbd4ce] px-3 text-xs font-semibold text-[#34483d]"
              onClick={() => setAmpPrices((current) => [...current, { id: crypto.randomUUID(), amperage: 0, monthlyPrice: "" }])}
              type="button"
            >
              Add amperage
            </button>
          )}
        </div>
        {ampPrices.length > 0 && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {ampPrices.map((price) => (
              <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded border border-[#edf1ee] p-3" key={price.id}>
                <div>
                  <label className="mb-2 block text-xs font-bold text-[#65756b]" htmlFor={`amperage-${price.id}`}>Amperage</label>
                  <input className={inputClass} disabled={!editable} id={`amperage-${price.id}`} inputMode="numeric" onChange={(event) => setAmpPrices((current) => current.map((item) => item.id === price.id ? { ...item, amperage: Number(event.target.value) } : item))} type="number" value={price.amperage || ""} />
                </div>
                <div>
                  <label className="mb-2 block text-xs font-bold text-[#65756b]" htmlFor={`amp-${price.id}`}>Monthly price</label>
                  <input className={inputClass} disabled={!editable} id={`amp-${price.id}`} inputMode="decimal" onChange={(event) => setAmpPrices((current) => current.map((item) => item.id === price.id ? { ...item, monthlyPrice: event.target.value } : item))} value={price.monthlyPrice} />
                </div>
                {editable && <button aria-label="Remove amperage price" className="mb-1 px-2 text-xs font-semibold text-[#8d4633]" onClick={() => setAmpPrices((current) => current.filter((item) => item.id !== price.id))} type="button">Remove</button>}
              </div>
            ))}
          </div>
        )}
        {ampPrices.length === 0 && <p className="mt-3 text-sm text-[#77857d]">No amperage prices configured.</p>}
      </div>

      {tariff.billCount > 0 && tariff.status === "DRAFT" && (
        <p className="mt-4 rounded bg-[#fff4d8] px-3 py-2.5 text-sm text-[#80631c]">
          This tariff is already referenced by {tariff.billCount} bill(s), so its values are read-only to preserve billing history.
        </p>
      )}

      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        <button
          className="h-10 rounded border border-[#dce4de] px-4 text-sm font-semibold text-[#52655b] disabled:opacity-50"
          onClick={cancelChanges}
          disabled={!editable || pending}
          type="button"
        >
          Cancel Changes
        </button>
        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          {status === "DRAFT" && tariff.billCount === 0 && (
            <button
              className="h-10 rounded border border-[#126d47] px-4 text-sm font-semibold text-[#126d47] disabled:opacity-60"
              disabled={pending}
              onClick={() => setConfirmActivation(true)}
              type="button"
            >
              Activate tariff
            </button>
          )}
          <button
            className="h-10 rounded bg-[#126d47] px-4 text-sm font-semibold text-white disabled:cursor-wait disabled:opacity-60"
            disabled={!editable || pending}
            onClick={saveChanges}
            type="button"
          >
            {pending ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>

      {confirmActivation && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-[#15251d]/35 px-4" role="dialog" aria-modal="true" aria-labelledby={`activate-title-${tariff.id}`}>
          <div className="w-full max-w-md rounded border border-[#dce4de] bg-white p-5 shadow-xl">
            <h2 className="text-lg font-semibold text-[#15251d]" id={`activate-title-${tariff.id}`}>Activate this tariff?</h2>
            <p className="mt-2 text-sm leading-6 text-[#637168]">
              Activation locks this tariff for {tariff.billingMonth}. Locked tariffs cannot be edited, preserving prices used for billing.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button className="h-10 rounded border border-[#dce4de] px-4 text-sm font-semibold text-[#52655b]" disabled={pending} onClick={() => setConfirmActivation(false)} type="button">Cancel</button>
              <button className="h-10 rounded bg-[#126d47] px-4 text-sm font-semibold text-white disabled:opacity-60" disabled={pending} onClick={activateTariff} type="button">{pending ? "Activating..." : "Confirm activation"}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
