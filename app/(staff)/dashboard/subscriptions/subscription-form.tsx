"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  createSubscriptionAction,
  type SubscriptionActionError,
} from "@/app/actions/subscriptions";
import type { SubscriptionPageOptions } from "@/app/lib/subscriptions/service";

const errorMessages: Record<SubscriptionActionError, string> = {
  INVALID_INPUT: "Review the highlighted fields and try again.",
  NOT_FOUND: "The selected subscription could not be found.",
  SUBSCRIBER_NOT_FOUND: "Choose an existing subscriber and try again.",
  SUBSCRIBER_INACTIVE: "Choose an active subscriber to create a subscription.",
  SUBSCRIBER_PLAN_UNSUPPORTED: "Subscriptions are available for fixed-amperage subscribers only.",
  NO_LOCKED_TARIFF: "There is no locked tariff available.",
  AMPERAGE_UNAVAILABLE: "That amperage is no longer available on the latest locked tariff.",
  OPEN_SUBSCRIPTION_EXISTS: "This subscriber already has an open subscription. Terminate it before creating another.",
  INVALID_TRANSITION: "That subscription operation is not valid for its current status.",
  UNCHANGED: "Choose an amperage different from the current subscription.",
  EFFECTIVE_DATE_ORDER: "The effective date cannot be earlier than this subscriber's latest subscription event.",
  FUTURE_EFFECTIVE_DATE: "The effective date cannot be in the future.",
  CONCURRENT_CHANGE: "The subscription changed while you were saving. Refresh and try again.",
  DATABASE_ERROR: "Could not create the subscription. Try again.",
};

const inputClass =
  "h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm outline-none focus:border-[#14734b] focus:ring-2 focus:ring-[#14734b]/10";

export function SubscriptionForm({
  options,
  today,
}: {
  options: SubscriptionPageOptions;
  today: string;
}) {
  const router = useRouter();
  const [subscriberId, setSubscriberId] = useState("");
  const [ampPriceId, setAmpPriceId] = useState(options.amperagePrices[0]?.id ?? "");
  const [effectiveDate, setEffectiveDate] = useState(today);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const selectedPrice = options.amperagePrices.find((item) => item.id === ampPriceId);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setCreatedId(null);
    setFieldErrors({});
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await createSubscriptionAction({
        subscriberId: formData.get("subscriberId"),
        tariffAmpPriceId: formData.get("tariffAmpPriceId"),
        effectiveDate: formData.get("effectiveDate"),
      });
      if (result.success) {
        setCreatedId(result.data.id);
        router.refresh();
      } else {
        setError(errorMessages[result.error]);
        setFieldErrors(result.fieldErrors ?? {});
      }
    });
  }

  return (
    <form className="space-y-5" onSubmit={submit}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field error={fieldErrors.subscriberId} id="subscriberId" label="Subscriber">
          <select
            aria-describedby={fieldErrors.subscriberId?.length ? "subscriberId-error" : undefined}
            aria-invalid={Boolean(fieldErrors.subscriberId?.length)}
            className={inputClass}
            id="subscriberId"
            name="subscriberId"
            onChange={(event) => setSubscriberId(event.target.value)}
            required
            value={subscriberId}
          >
            <option value="">Select a subscriber</option>
            {options.subscribers.map((subscriber) => (
              <option key={subscriber.id} value={subscriber.id}>
                {subscriber.accountNumber} · {subscriber.name}{subscriber.phone ? ` · ${subscriber.phone}` : ""}
              </option>
            ))}
          </select>
        </Field>
        <Field error={fieldErrors.tariffAmpPriceId} id="tariffAmpPriceId" label="Amperage">
          <select
            aria-describedby={fieldErrors.tariffAmpPriceId?.length ? "tariffAmpPriceId-error" : undefined}
            aria-invalid={Boolean(fieldErrors.tariffAmpPriceId?.length)}
            className={inputClass}
            id="tariffAmpPriceId"
            name="tariffAmpPriceId"
            onChange={(event) => setAmpPriceId(event.target.value)}
            required
            value={ampPriceId}
          >
            {options.amperagePrices.map((price) => (
              <option key={price.id} value={price.id}>
                {price.amperage} A · {price.monthlyPrice} / month
              </option>
            ))}
          </select>
        </Field>
        <Field id="monthlyPrice" label="Monthly amperage price">
          <output className={`${inputClass} flex items-center bg-[#f8faf8] text-[#34483d]`} id="monthlyPrice">
            {selectedPrice ? `${selectedPrice.monthlyPrice} / month` : "Select an amperage"}
          </output>
        </Field>
        <Field error={fieldErrors.effectiveDate} id="effectiveDate" label="Start date">
          <input
            aria-describedby={fieldErrors.effectiveDate?.length ? "effectiveDate-error" : undefined}
            aria-invalid={Boolean(fieldErrors.effectiveDate?.length)}
            className={inputClass}
            id="effectiveDate"
            max={today}
            name="effectiveDate"
            onChange={(event) => setEffectiveDate(event.target.value)}
            required
            type="date"
            value={effectiveDate}
          />
          <p className="mt-1 text-xs text-[#77857d]">
            Locked tariff {selectedPrice?.tariffMonth ?? options.tariffMonth ?? "not selected"} · price is saved as a snapshot.
          </p>
        </Field>
      </div>

      {error && (
        <p aria-live="polite" className="rounded border border-[#edcbbf] bg-[#fff5ef] px-3 py-2.5 text-sm text-[#8d4633]" role="alert">
          {error}
        </p>
      )}
      {createdId && (
        <div aria-live="polite" className="rounded border border-[#bdd8c7] bg-[#eef7f1] px-3 py-3 text-sm text-[#126d47]" role="status">
          <p className="font-semibold">Subscription created.</p>
          <Link className="mt-1 inline-block font-semibold underline" href={`/dashboard/subscriptions/${createdId}`}>
            View subscription details
          </Link>
        </div>
      )}
      <div className="flex flex-col-reverse gap-3 border-t border-[#edf1ee] pt-5 sm:flex-row sm:justify-between">
        <Link className="flex h-11 items-center justify-center rounded border border-[#dce4de] px-4 text-sm font-semibold text-[#52655b]" href="/dashboard/subscriptions">
          Cancel
        </Link>
        <button className="h-11 rounded bg-[#126d47] px-5 text-sm font-semibold text-white hover:bg-[#0e5c3b] disabled:cursor-wait disabled:opacity-60" disabled={pending || !subscriberId || !ampPriceId} type="submit">
          {pending ? "Creating..." : "Create subscription"}
        </button>
      </div>
    </form>
  );
}

function Field({
  children,
  error,
  id,
  label,
}: {
  children: ReactNode;
  error?: string[];
  id: string;
  label: string;
}) {
  return (
    <div>
      <label className="mb-2 block text-sm font-semibold text-[#34483d]" htmlFor={id}>{label}</label>
      {children}
      {error && error.length > 0 && (
        <p className="mt-1 text-xs text-[#8d4633]" id={`${id}-error`}>{error.join(" ")}</p>
      )}
    </div>
  );
}
