"use client";

import { startTransition, useState } from "react";
import type { PriceListItem } from "@/app/actions/prices";
import { updatePricesAction } from "@/app/actions/prices";

export function PriceForm({ tariff }: { tariff: PriceListItem }) {
  const [kwhRate, setKwhRate] = useState(tariff.kwhRate);
  const [fixedFee, setFixedFee] = useState(tariff.fixedFee);
  const [ampPrices, setAmpPrices] = useState(tariff.ampPrices);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function cancelChanges() {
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
      const result = await updatePricesAction({
        tariffId: tariff.id,
        kwhRate,
        fixedFee,
        ampPrices: ampPrices.map((price) => ({
          amperage: price.amperage,
          monthlyPrice: price.monthlyPrice,
        })),
      });

      if (result.success) {
        setMessage("Prices updated successfully.");
      } else {
        setError(result.error);
      }
      setPending(false);
    });
  }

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
        <span className={`w-fit rounded px-2 py-1 text-xs font-bold ${tariff.status === "LOCKED" ? "bg-[#edf1ee] text-[#52655b]" : "bg-[#fff4d8] text-[#80631c]"}`}>
          {tariff.status}
        </span>
      </div>

      {message && <p aria-live="polite" className="mt-4 rounded border border-[#bdd8c7] bg-[#eef7f1] px-3 py-2.5 text-sm text-[#126d47]" role="status">{message}</p>}
      {error && <p aria-live="polite" className="mt-4 rounded border border-[#edcbbf] bg-[#fff5ef] px-3 py-2.5 text-sm text-[#8d4633]" role="alert">{error}</p>}

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-2 block text-sm font-semibold text-[#34483d]" htmlFor={`kwh-${tariff.id}`}>
            kWh rate
          </label>
          <input
            className="h-11 w-full rounded border border-[#cbd4ce] px-3 text-sm outline-none focus:border-[#14734b]"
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
            className="h-11 w-full rounded border border-[#cbd4ce] px-3 text-sm outline-none focus:border-[#14734b]"
            id={`fixed-${tariff.id}`}
            inputMode="decimal"
            onChange={(event) => setFixedFee(event.target.value)}
            value={fixedFee}
          />
        </div>
      </div>

      {ampPrices.length > 0 && (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-[#34483d]">Fixed-amperage prices</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {ampPrices.map((price) => (
              <div key={price.id}>
                <label className="mb-2 block text-xs font-bold text-[#65756b]" htmlFor={`amp-${price.id}`}>
                  {price.amperage} A monthly price
                </label>
                <input
                  className="h-11 w-full rounded border border-[#cbd4ce] px-3 text-sm outline-none focus:border-[#14734b]"
                  id={`amp-${price.id}`}
                  inputMode="decimal"
                  onChange={(event) =>
                    setAmpPrices((current) =>
                      current.map((item) =>
                        item.id === price.id
                          ? { ...item, monthlyPrice: event.target.value }
                          : item
                      )
                    )
                  }
                  value={price.monthlyPrice}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button
          className="h-10 rounded border border-[#dce4de] px-4 text-sm font-semibold text-[#52655b]"
          onClick={cancelChanges}
          type="button"
        >
          Cancel Changes
        </button>
        <button
          className="h-10 rounded bg-[#126d47] px-4 text-sm font-semibold text-white disabled:cursor-wait disabled:opacity-60"
          disabled={pending}
          onClick={saveChanges}
          type="button"
        >
          {pending ? "Saving..." : "Save Changes"}
        </button>
      </div>
    </section>
  );
}
