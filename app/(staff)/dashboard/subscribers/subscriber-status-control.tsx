"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  setSubscriberActiveAction,
  type SubscriberActionError,
} from "@/app/actions/subscribers";

const errorMessages: Record<SubscriberActionError, string> = {
  INVALID_INPUT: "Invalid subscriber status request.",
  NOT_FOUND: "This subscriber no longer exists.",
  ROUTE_NOT_FOUND: "The assigned route could not be found.",
  DUPLICATE_ACCOUNT_NUMBER: "That account number is already in use.",
  UNCHANGED: "The subscriber already has that status.",
  ROUTE_POSITION_EXHAUSTED: "The selected route cannot accept another subscriber.",
  CONCURRENT_CHANGE: "The subscriber changed. Refresh and try again.",
  DATABASE_ERROR: "Could not update subscriber status. Try again.",
};

export function SubscriberStatusControl({
  id,
  name,
  active,
}: {
  id: string;
  name: string;
  active: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  function changeStatus() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await setSubscriberActiveAction({ id, active: !active });
      if (result.success) {
        setMessage(active ? "Subscriber deactivated." : "Subscriber activated.");
        setConfirming(false);
        router.refresh();
      } else {
        setError(errorMessages[result.error]);
      }
    });
  }

  return (
    <div>
      {message && (
        <p aria-live="polite" className="mb-3 rounded border border-[#bdd8c7] bg-[#eef7f1] px-3 py-2.5 text-sm text-[#126d47]" role="status">
          {message}
        </p>
      )}
      {error && (
        <p aria-live="polite" className="mb-3 rounded border border-[#edcbbf] bg-[#fff5ef] px-3 py-2.5 text-sm text-[#8d4633]" role="alert">
          {error}
        </p>
      )}
      <button
        className={`h-10 rounded border px-4 text-sm font-semibold disabled:opacity-60 ${active ? "border-[#d8bdb2] text-[#8d4633] hover:bg-[#fff5ef]" : "border-[#126d47] text-[#126d47] hover:bg-[#eef7f1]"}`}
        disabled={pending}
        onClick={() => setConfirming(true)}
        type="button"
      >
        {active ? "Deactivate subscriber" : "Activate subscriber"}
      </button>

      {confirming && (
        <div
          aria-labelledby="subscriber-status-title"
          aria-modal="true"
          className="fixed inset-0 z-50 grid place-items-center bg-[#15251d]/35 px-4"
          role="dialog"
        >
          <div className="w-full max-w-md rounded border border-[#dce4de] bg-white p-5 shadow-xl">
            <h2 className="text-lg font-semibold text-[#15251d]" id="subscriber-status-title">
              {active ? "Deactivate this subscriber?" : "Activate this subscriber?"}
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#637168]">
              {active
                ? `${name} will be marked inactive. Their subscriber record and linked historical records will be preserved.`
                : `${name} will be marked active. Their subscriber record and linked historical records will be preserved.`}
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                className="h-10 rounded border border-[#dce4de] px-4 text-sm font-semibold text-[#52655b]"
                disabled={pending}
                onClick={() => setConfirming(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="h-10 rounded bg-[#126d47] px-4 text-sm font-semibold text-white disabled:opacity-60"
                disabled={pending}
                onClick={changeStatus}
                type="button"
              >
                {pending ? "Saving..." : active ? "Confirm deactivation" : "Confirm activation"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
