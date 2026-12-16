"use client";

import {
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
  createSubscriberAction,
  updateSubscriberAction,
  type SubscriberActionError,
} from "@/app/actions/subscribers";
import type {
  SubscriberRouteOption,
  SubscriberView,
} from "@/app/lib/subscribers/service";

type SubscriberFormValues = {
  accountNumber: string;
  name: string;
  phone: string;
  address: string;
  routeId: string;
  notes: string;
  planType: "METERED" | "FIXED_AMPERE";
  amperage: string;
};

const errorMessages: Record<SubscriberActionError, string> = {
  INVALID_INPUT: "Review the highlighted fields and try again.",
  NOT_FOUND: "This subscriber no longer exists.",
  ROUTE_NOT_FOUND: "Choose an existing route and try again.",
  DUPLICATE_ACCOUNT_NUMBER: "That account number is already in use.",
  UNCHANGED: "The subscriber already has that status.",
  ROUTE_POSITION_EXHAUSTED: "The selected route cannot accept another subscriber.",
  CONCURRENT_CHANGE: "The subscriber changed while you were editing. Refresh and try again.",
  DATABASE_ERROR: "Could not save the subscriber. Try again.",
};

const inputClass =
  "h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm outline-none focus:border-[#14734b] focus:ring-2 focus:ring-[#14734b]/10";

export function SubscriberForm({
  subscriber,
  routes,
}: {
  subscriber?: SubscriberView;
  routes: SubscriberRouteOption[];
}) {
  const router = useRouter();
  const [values, setValues] = useState<SubscriberFormValues>(() => ({
    accountNumber: subscriber?.accountNumber ?? "",
    name: subscriber?.name ?? "",
    phone: subscriber?.phone ?? "",
    address: subscriber?.address ?? "",
    routeId: subscriber?.routeId ?? routes.find((route) => route.active)?.id ?? "",
    notes: subscriber?.notes ?? "",
    planType: subscriber?.planType ?? "METERED",
    amperage: subscriber?.amperage?.toString() ?? "",
  }));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [pending, beginTransition] = useTransition();

  function updateValue(field: keyof SubscriberFormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: [] }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setSavedId(null);
    setFieldErrors({});

    const formData = Object.fromEntries(new FormData(event.currentTarget).entries());
    const input = subscriber ? { ...formData, id: subscriber.id } : formData;
    beginTransition(async () => {
      const result = subscriber
        ? await updateSubscriberAction(input)
        : await createSubscriberAction(input);
      if (result.success) {
        setSuccess(
          subscriber ? "Subscriber details updated." : "Subscriber added successfully."
        );
        setSavedId(result.data.id);
        router.refresh();
      } else {
        setError(errorMessages[result.error]);
        setFieldErrors(result.fieldErrors ?? {});
      }
    });
  }

  return (
    <form className="space-y-5" onSubmit={submit}>
      {subscriber && (
        <input
          name="expectedUpdatedAt"
          type="hidden"
          value={subscriber.updatedAt}
        />
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          error={fieldErrors.accountNumber}
          id="accountNumber"
          label="Account number"
        >
          <input
            aria-invalid={Boolean(fieldErrors.accountNumber?.length)}
            aria-describedby={fieldErrors.accountNumber?.length ? "accountNumber-error" : undefined}
            className={inputClass}
            id="accountNumber"
            maxLength={255}
            name="accountNumber"
            onChange={(event) => updateValue("accountNumber", event.target.value)}
            required
            value={values.accountNumber}
          />
        </Field>
        <Field error={fieldErrors.name} id="name" label="Full name">
          <input
            aria-invalid={Boolean(fieldErrors.name?.length)}
            aria-describedby={fieldErrors.name?.length ? "name-error" : undefined}
            className={inputClass}
            id="name"
            maxLength={255}
            name="name"
            onChange={(event) => updateValue("name", event.target.value)}
            required
            value={values.name}
          />
        </Field>
        <Field error={fieldErrors.phone} id="phone" label="Phone number">
          <input
            aria-invalid={Boolean(fieldErrors.phone?.length)}
            aria-describedby={fieldErrors.phone?.length ? "phone-error" : undefined}
            autoComplete="tel"
            className={inputClass}
            id="phone"
            maxLength={32}
            name="phone"
            onChange={(event) => updateValue("phone", event.target.value)}
            required
            type="tel"
            value={values.phone}
          />
        </Field>
        <Field error={fieldErrors.routeId} id="routeId" label="Assigned route">
          <select
            aria-invalid={Boolean(fieldErrors.routeId?.length)}
            aria-describedby={fieldErrors.routeId?.length ? "routeId-error" : undefined}
            className={inputClass}
            id="routeId"
            name="routeId"
            onChange={(event) => updateValue("routeId", event.target.value)}
            required
            value={values.routeId}
          >
            <option disabled value="">Select a route</option>
            {routes.map((route) => (
              <option key={route.id} value={route.id}>
                {route.name}{route.active ? "" : " (Inactive)"}
              </option>
            ))}
          </select>
        </Field>
        <Field error={fieldErrors.address} id="address" label="Address">
          <textarea
            aria-invalid={Boolean(fieldErrors.address?.length)}
            aria-describedby={fieldErrors.address?.length ? "address-error" : undefined}
            className={`${inputClass} h-24 resize-y py-3`}
            id="address"
            maxLength={2_000}
            name="address"
            onChange={(event) => updateValue("address", event.target.value)}
            required
            value={values.address}
          />
        </Field>
        <Field
          error={fieldErrors.notes}
          hint="Optional"
          id="notes"
          label="Notes"
        >
          <textarea
            aria-invalid={Boolean(fieldErrors.notes?.length)}
            aria-describedby={fieldErrors.notes?.length ? "notes-error" : undefined}
            className={`${inputClass} h-24 resize-y py-3`}
            id="notes"
            maxLength={10_000}
            name="notes"
            onChange={(event) => updateValue("notes", event.target.value)}
            value={values.notes}
          />
        </Field>
        <Field
          error={fieldErrors.planType}
          id="planType"
          label="Existing service plan"
        >
          <select
            aria-invalid={Boolean(fieldErrors.planType?.length)}
            aria-describedby={fieldErrors.planType?.length ? "planType-error" : undefined}
            className={inputClass}
            id="planType"
            name="planType"
            onChange={(event) => {
              const planType = event.target.value;
              if (planType === "METERED" || planType === "FIXED_AMPERE") {
                updateValue("planType", planType);
              }
            }}
            required
            value={values.planType}
          >
            <option value="METERED">Metered</option>
            <option value="FIXED_AMPERE">Fixed amperage</option>
          </select>
        </Field>
        <Field
          error={fieldErrors.amperage}
          hint="Optional; up to 1,000 A"
          id="amperage"
          label="Amperage"
        >
          <input
            aria-invalid={Boolean(fieldErrors.amperage?.length)}
            aria-describedby={fieldErrors.amperage?.length ? "amperage-error" : undefined}
            className={inputClass}
            id="amperage"
            inputMode="numeric"
            max={1_000}
            min={1}
            name="amperage"
            onChange={(event) => updateValue("amperage", event.target.value)}
            type="number"
            value={values.amperage}
          />
        </Field>
      </div>

      {error && (
        <p aria-live="polite" className="rounded border border-[#edcbbf] bg-[#fff5ef] px-3 py-2.5 text-sm text-[#8d4633]" role="alert">
          {error}
        </p>
      )}
      {success && (
        <div aria-live="polite" className="rounded border border-[#bdd8c7] bg-[#eef7f1] px-3 py-3 text-sm text-[#126d47]" role="status">
          <p className="font-semibold">{success}</p>
          {savedId && (
            <a className="mt-1 inline-block font-semibold underline" href={`/dashboard/subscribers/${savedId}`}>
              View subscriber details
            </a>
          )}
        </div>
      )}
      <div className="flex flex-col-reverse gap-3 border-t border-[#edf1ee] pt-5 sm:flex-row sm:justify-between">
        <a
          className="flex h-11 items-center justify-center rounded border border-[#dce4de] px-4 text-sm font-semibold text-[#52655b]"
          href={subscriber ? `/dashboard/subscribers/${subscriber.id}` : "/dashboard/subscribers"}
        >
          Cancel
        </a>
        <button
          className="h-11 rounded bg-[#126d47] px-5 text-sm font-semibold text-white hover:bg-[#0e5c3b] disabled:cursor-wait disabled:opacity-60"
          disabled={pending || routes.length === 0}
          type="submit"
        >
          {pending ? "Saving..." : subscriber ? "Save changes" : "Add subscriber"}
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
        {label}
        {hint && <span className="ml-1 font-normal text-[#77857d]">({hint})</span>}
      </label>
      {children}
      {error && error.length > 0 && (
        <p className="mt-1 text-xs text-[#8d4633]" id={`${id}-error`}>
          {error.join(" ")}
        </p>
      )}
    </div>
  );
}
