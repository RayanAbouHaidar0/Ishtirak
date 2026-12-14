"use client";

import { startTransition, useState } from "react";
import { createTariffAction } from "@/app/actions/prices";

type AmpPriceDraft = { key: number; amperage: string; monthlyPrice: string };

export function TariffCreateForm() {
  const [billingMonth, setBillingMonth] = useState("");
  const [kwhRate, setKwhRate] = useState("");
  const [fixedFee, setFixedFee] = useState("");
  const [ampPrices, setAmpPrices] = useState<AmpPriceDraft[]>([]);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nextKey, setNextKey] = useState(0);

  function resetForm() {
    setBillingMonth("");
    setKwhRate("");
    setFixedFee("");
    setAmpPrices([]);
    setMessage(null);
    setError(null);
  }

  function submit() {
    setPending(true);
    setMessage(null);
    setError(null);

    startTransition(async () => {
      const result = await createTariffAction({
        billingMonth,
        kwhRate,
        fixedFee,
        ampPrices: ampPrices.map((price) => ({
          amperage: Number(price.amperage),
          monthlyPrice: price.monthlyPrice,
        })),
      });

      if (result.success) {
        setMessage(result.message);
        setBillingMonth("");
        setKwhRate("");
        setFixedFee("");
        setAmpPrices([]);
      } else {
        setError(result.error);
      }
      setPending(false);
    });
  }

  const inputClass = "h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm outline-none focus:border-[#14734b]";

  return (
    <section className="rounded border border-[#dce4de] bg-white p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-[#15251d]">Create tariff</h2>
          <p className="mt-1 text-sm text-[#637168]">Create one draft tariff for a billing month.</p>
        </div>
        {message && (
          <button className="h-9 shrink-0 rounded border border-[#bdd8c7] px-3 text-sm font-semibold text-[#126d47]" onClick={resetForm} type="button">
            Create another
          </button>
        )}
      </div>

      {message && <p aria-live="polite" className="mt-4 rounded border border-[#bdd8c7] bg-[#eef7f1] px-3 py-2.5 text-sm text-[#126d47]" role="status">{message}</p>}
      {error && <p aria-live="polite" className="mt-4 rounded border border-[#edcbbf] bg-[#fff5ef] px-3 py-2.5 text-sm text-[#8d4633]" role="alert">{error}</p>}

      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <Field label="Billing month" id="new-tariff-month">
          <input className={inputClass} id="new-tariff-month" onChange={(event) => setBillingMonth(event.target.value)} type="month" value={billingMonth} />
        </Field>
        <Field label="Price per kWh" id="new-tariff-kwh">
          <input className={inputClass} id="new-tariff-kwh" inputMode="decimal" onChange={(event) => setKwhRate(event.target.value)} placeholder="0.0000" value={kwhRate} />
        </Field>
        <Field label="Fixed fee" id="new-tariff-fixed">
          <input className={inputClass} id="new-tariff-fixed" inputMode="decimal" onChange={(event) => setFixedFee(event.target.value)} placeholder="0.00" value={fixedFee} />
        </Field>
      </div>

      <div className="mt-6">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[#34483d]">Amperage monthly prices</h3>
          <button
            className="h-9 rounded border border-[#cbd4ce] px-3 text-sm font-semibold text-[#34483d]"
            onClick={() => {
              setAmpPrices((current) => [...current, { key: nextKey, amperage: "", monthlyPrice: "" }]);
              setNextKey((value) => value + 1);
            }}
            type="button"
          >
            Add amperage
          </button>
        </div>

        {ampPrices.length === 0 ? (
          <p className="mt-3 rounded bg-[#f4f7f5] px-3 py-3 text-sm text-[#77857d]">Add the supported amperage levels and their monthly prices.</p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {ampPrices.map((price) => (
              <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded border border-[#edf1ee] p-3" key={price.key}>
                <Field label="Amperage" id={`new-amp-${price.key}`}>
                  <input className={inputClass} id={`new-amp-${price.key}`} inputMode="numeric" onChange={(event) => setAmpPrices((current) => current.map((item) => item.key === price.key ? { ...item, amperage: event.target.value } : item))} placeholder="e.g. 5" value={price.amperage} />
                </Field>
                <Field label="Monthly price" id={`new-price-${price.key}`}>
                  <input className={inputClass} id={`new-price-${price.key}`} inputMode="decimal" onChange={(event) => setAmpPrices((current) => current.map((item) => item.key === price.key ? { ...item, monthlyPrice: event.target.value } : item))} placeholder="0.00" value={price.monthlyPrice} />
                </Field>
                <button aria-label="Remove amperage row" className="mb-1 h-9 px-2 text-xs font-semibold text-[#8d4633]" onClick={() => setAmpPrices((current) => current.filter((item) => item.key !== price.key))} type="button">
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-6 flex justify-end">
        <button className="h-10 rounded bg-[#126d47] px-4 text-sm font-semibold text-white disabled:cursor-wait disabled:opacity-60" disabled={pending} onClick={submit} type="button">
          {pending ? "Creating..." : "Create draft tariff"}
        </button>
      </div>
    </section>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-2 block text-xs font-bold text-[#65756b]" htmlFor={id}>{label}</label>
      {children}
    </div>
  );
}
