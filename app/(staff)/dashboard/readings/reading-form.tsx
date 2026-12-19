"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createReadingAction, type ReadingActionError } from "@/app/actions/readings";
import type { ReadingSubscriberOption } from "@/app/lib/readings/service";

const errorMessages: Record<ReadingActionError, string> = {
  INVALID_INPUT: "Review the highlighted fields and try again.",
  SUBSCRIBER_NOT_FOUND: "The selected subscriber no longer exists.",
  SUBSCRIBER_NOT_ELIGIBLE: "Choose an active metered subscriber.",
  DUPLICATE_READING: "A reading already exists for that subscriber and billing month.",
  NOT_FOUND: "The reading could not be found.",
  CONCURRENT_CHANGE: "The subscriber changed while saving. Refresh and try again.",
  DATABASE_ERROR: "Could not save the reading. Try again.",
};

const inputClass = "h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm outline-none focus:border-[#14734b] focus:ring-2 focus:ring-[#14734b]/10";

export function ReadingForm({
  subscribers,
  today,
}: {
  subscribers: ReadingSubscriberOption[];
  today: string;
}) {
  const router = useRouter();
  const [previous, setPrevious] = useState("");
  const [current, setCurrent] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, beginTransition] = useTransition();
  const consumption = previous !== "" && current !== ""
    ? Number(current) - Number(previous)
    : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});
    const formData = Object.fromEntries(new FormData(event.currentTarget).entries());
    beginTransition(async () => {
      const result = await createReadingAction(formData);
      if (result.success) {
        router.push(`/dashboard/readings/${result.data.id}`);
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
          <select aria-describedby={fieldErrors.subscriberId?.length ? "subscriberId-error" : undefined} aria-invalid={Boolean(fieldErrors.subscriberId?.length)} className={inputClass} id="subscriberId" name="subscriberId" required>
            <option value="">Select a subscriber</option>
            {subscribers.map((subscriber) => (
              <option key={subscriber.id} value={subscriber.id}>
                {subscriber.accountNumber} · {subscriber.name} · {subscriber.routeName}
              </option>
            ))}
          </select>
        </Field>
        <Field error={fieldErrors.billingMonth} id="billingMonth" label="Billing month">
          <input aria-describedby={fieldErrors.billingMonth?.length ? "billingMonth-error" : undefined} aria-invalid={Boolean(fieldErrors.billingMonth?.length)} className={inputClass} defaultValue={today.slice(0, 7)} id="billingMonth" name="billingMonth" required type="month" />
        </Field>
        <Field error={fieldErrors.readingDate} id="readingDate" label="Reading date">
          <input aria-describedby={fieldErrors.readingDate?.length ? "readingDate-error" : undefined} aria-invalid={Boolean(fieldErrors.readingDate?.length)} className={inputClass} defaultValue={today} id="readingDate" name="readingDate" required type="date" />
        </Field>
        <Field error={fieldErrors.previousReading} id="previousReading" label="Previous meter reading">
          <input aria-describedby={fieldErrors.previousReading?.length ? "previousReading-error" : undefined} aria-invalid={Boolean(fieldErrors.previousReading?.length)} className={inputClass} id="previousReading" inputMode="numeric" max={2_147_483_647} min={0} name="previousReading" onChange={(event) => setPrevious(event.target.value)} required type="number" value={previous} />
        </Field>
        <Field error={fieldErrors.currentReading} id="currentReading" label="Current meter reading">
          <input aria-describedby={fieldErrors.currentReading?.length ? "currentReading-error" : undefined} aria-invalid={Boolean(fieldErrors.currentReading?.length)} className={inputClass} id="currentReading" inputMode="numeric" max={2_147_483_647} min={0} name="currentReading" onChange={(event) => setCurrent(event.target.value)} required type="number" value={current} />
        </Field>
        <div className="rounded border border-[#dce4de] bg-[#f8faf8] px-4 py-3">
          <p className="text-xs font-bold tracking-wide text-[#839087]">CONSUMED KWH</p>
          <p aria-live="polite" className={`mt-2 text-lg font-semibold ${consumption !== null && consumption < 0 ? "text-[#8d4633]" : "text-[#15251d]"}`}>
            {consumption === null ? "—" : consumption}
          </p>
          {consumption !== null && consumption < 0 && <p className="mt-1 text-xs text-[#8d4633]">Current reading cannot be lower than previous.</p>}
        </div>
        <Field error={fieldErrors.notes} id="notes" label="Notes" hint="Optional">
          <textarea aria-describedby={fieldErrors.notes?.length ? "notes-error" : undefined} aria-invalid={Boolean(fieldErrors.notes?.length)} className={`${inputClass} h-24 resize-y py-3`} id="notes" maxLength={10_000} name="notes" />
        </Field>
      </div>
      {error && <p aria-live="polite" className="rounded border border-[#edcbbf] bg-[#fff5ef] px-3 py-2.5 text-sm text-[#8d4633]" role="alert">{error}</p>}
      <div className="flex flex-col-reverse gap-3 border-t border-[#edf1ee] pt-5 sm:flex-row sm:justify-between">
        <Link className="flex h-11 items-center justify-center rounded border border-[#dce4de] px-4 text-sm font-semibold text-[#52655b]" href="/dashboard/readings">Cancel</Link>
        <button className="h-11 rounded bg-[#126d47] px-5 text-sm font-semibold text-white hover:bg-[#0e5c3b] disabled:cursor-wait disabled:opacity-60" disabled={pending} type="submit">
          {pending ? "Saving..." : "Record reading"}
        </button>
      </div>
    </form>
  );
}

function Field({
  children,
  error,
  hint,
  id,
  label,
}: {
  children: ReactNode;
  error?: string[];
  hint?: string;
  id: string;
  label: string;
}) {
  return (
    <div>
      <label className="mb-2 block text-sm font-semibold text-[#34483d]" htmlFor={id}>
        {label}{hint && <span className="ml-1 font-normal text-[#77857d]">({hint})</span>}
      </label>
      {children}
      {error?.length ? <p className="mt-1 text-xs text-[#8d4633]" id={`${id}-error`}>{error.join(" ")}</p> : null}
    </div>
  );
}
