"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  changeSubscriptionAmperageAction,
  changeSubscriptionStatusAction,
  type SubscriptionActionError,
} from "@/app/actions/subscriptions";
import type { AmperagePriceOption, SubscriptionStatus } from "@/app/lib/subscriptions/service";

const errorMessages: Record<SubscriptionActionError, string> = {
  INVALID_INPUT: "Review the highlighted fields and try again.",
  NOT_FOUND: "This subscription no longer exists.",
  SUBSCRIBER_NOT_FOUND: "The subscriber could not be found.",
  SUBSCRIBER_INACTIVE: "This subscriber is inactive.",
  SUBSCRIBER_PLAN_UNSUPPORTED: "This subscriber does not have the fixed-amperage plan.",
  NO_LOCKED_TARIFF: "There is no locked tariff available.",
  AMPERAGE_UNAVAILABLE: "That amperage is no longer available on the latest locked tariff.",
  OPEN_SUBSCRIPTION_EXISTS: "This subscriber already has an open subscription.",
  INVALID_TRANSITION: "That operation is not valid for this subscription status.",
  UNCHANGED: "Choose an amperage different from the current subscription.",
  EFFECTIVE_DATE_ORDER: "The effective date cannot be earlier than this subscriber's latest subscription event.",
  FUTURE_EFFECTIVE_DATE: "The effective date cannot be in the future.",
  CONCURRENT_CHANGE: "The subscription changed while you were saving. Refresh and try again.",
  DATABASE_ERROR: "Could not update the subscription. Try again.",
};

const inputClass =
  "h-11 rounded border border-[#cbd4ce] bg-white px-3 text-sm outline-none focus:border-[#14734b] focus:ring-2 focus:ring-[#14734b]/10";

export function SubscriptionControls({
  amperagePrices,
  currentAmperage,
  id,
  status,
  today,
}: {
  amperagePrices: AmperagePriceOption[];
  currentAmperage: number;
  id: string;
  status: SubscriptionStatus;
  today: string;
}) {
  const router = useRouter();
  const [effectiveDate, setEffectiveDate] = useState(today);
  const [selectedPriceId, setSelectedPriceId] = useState(
    amperagePrices.find((item) => item.amperage !== currentAmperage)?.id ?? ""
  );
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirmTerminate, setConfirmTerminate] = useState(false);
  const [pending, startTransition] = useTransition();
  const otherPrices = amperagePrices.filter((item) => item.amperage !== currentAmperage);

  function changeAmperage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await changeSubscriptionAmperageAction({
        subscriptionId: id,
        tariffAmpPriceId: formData.get("tariffAmpPriceId"),
        effectiveDate: formData.get("effectiveDate"),
      });
      if (result.success) {
        setSuccess("Amperage changed and added to subscription history.");
        router.refresh();
      } else {
        setError(errorMessages[result.error]);
      }
    });
  }

  function changeStatus(operation: "SUSPEND" | "REACTIVATE" | "TERMINATE") {
    setError(null);
    setSuccess(null);
    setConfirmTerminate(false);
    startTransition(async () => {
      const result = await changeSubscriptionStatusAction({
        subscriptionId: id,
        operation,
        effectiveDate,
      });
      if (result.success) {
        setSuccess(
          operation === "SUSPEND"
            ? "Subscription suspended."
            : operation === "REACTIVATE"
              ? "Subscription reactivated."
              : "Subscription terminated."
        );
        router.refresh();
      } else {
        setError(errorMessages[result.error]);
      }
    });
  }

  return (
    <div className="mt-5 space-y-5">
      <div className="max-w-xs">
        <label className="mb-2 block text-sm font-semibold text-[#34483d]" htmlFor="subscription-effective-date">
          Effective date
        </label>
        <input
          className={`${inputClass} w-full`}
          id="subscription-effective-date"
          max={today}
          onChange={(event) => setEffectiveDate(event.target.value)}
          required
          type="date"
          value={effectiveDate}
        />
        <p className="mt-1 text-xs text-[#77857d]">Dates must be today or earlier, and cannot precede the latest event.</p>
      </div>

      <form className="grid gap-3 border-t border-[#edf1ee] pt-5 sm:grid-cols-[minmax(200px,1fr)_auto]" onSubmit={changeAmperage}>
        <div>
          <label className="mb-2 block text-sm font-semibold text-[#34483d]" htmlFor="subscription-new-amperage">
            Change amperage
          </label>
          {otherPrices.length > 0 ? (
            <select
              className={`${inputClass} w-full`}
              id="subscription-new-amperage"
              name="tariffAmpPriceId"
              onChange={(event) => setSelectedPriceId(event.target.value)}
              required
              value={selectedPriceId}
            >
              {otherPrices.map((price) => (
                <option key={price.id} value={price.id}>
                  {price.amperage} A · {price.monthlyPrice} / month
                </option>
              ))}
            </select>
          ) : (
            <p className="rounded border border-[#edf1ee] bg-[#f8faf8] px-3 py-3 text-sm text-[#77857d]">
              No different amperage options are available on the latest locked tariff.
            </p>
          )}
          {selectedPriceId && otherPrices.length > 0 && (
            <input name="effectiveDate" type="hidden" value={effectiveDate} />
          )}
        </div>
        <button
          className="h-11 self-end rounded bg-[#126d47] px-4 text-sm font-semibold text-white hover:bg-[#0e5c3b] disabled:opacity-50"
          disabled={pending || !selectedPriceId || otherPrices.length === 0}
          type="submit"
        >
          Change amperage
        </button>
      </form>

      <div className="flex flex-wrap gap-3 border-t border-[#edf1ee] pt-5">
        {status === "ACTIVE" ? (
          <button className="h-10 rounded border border-[#cbd4ce] px-4 text-sm font-semibold text-[#52655b] disabled:opacity-50" disabled={pending} onClick={() => changeStatus("SUSPEND")} type="button">
            Suspend
          </button>
        ) : (
          <button className="h-10 rounded bg-[#126d47] px-4 text-sm font-semibold text-white hover:bg-[#0e5c3b] disabled:opacity-50" disabled={pending} onClick={() => changeStatus("REACTIVATE")} type="button">
            Reactivate
          </button>
        )}
        <button className="h-10 rounded border border-[#b7806d] px-4 text-sm font-semibold text-[#8d4633] disabled:opacity-50" disabled={pending} onClick={() => setConfirmTerminate(true)} type="button">
          Terminate
        </button>
      </div>

      {confirmTerminate && (
        <div
          aria-labelledby="terminate-confirmation-title"
          aria-modal="true"
          className="fixed inset-0 z-50 grid place-items-center bg-[#15251d]/35 px-4"
          role="dialog"
        >
          <div className="w-full max-w-md rounded border border-[#dce4de] bg-white p-5 shadow-xl">
            <h2 className="text-lg font-semibold text-[#15251d]" id="terminate-confirmation-title">
              Terminate this subscription?
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#637168]">
              This cannot be undone. A new subscription may be created after termination.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button className="h-10 rounded border border-[#dce4de] px-4 text-sm font-semibold text-[#52655b]" disabled={pending} onClick={() => setConfirmTerminate(false)} type="button">
                Keep subscription
              </button>
              <button className="h-10 rounded bg-[#8d4633] px-4 text-sm font-semibold text-white disabled:opacity-50" disabled={pending} onClick={() => changeStatus("TERMINATE")} type="button">
                {pending ? "Saving..." : "Confirm termination"}
              </button>
            </div>
          </div>
        </div>
      )}

      {error && <p aria-live="polite" className="rounded border border-[#edcbbf] bg-[#fff5ef] px-3 py-2.5 text-sm text-[#8d4633]" role="alert">{error}</p>}
      {success && <p aria-live="polite" className="rounded border border-[#bdd8c7] bg-[#eef7f1] px-3 py-2.5 text-sm text-[#126d47]" role="status">{success}</p>}
    </div>
  );
}
