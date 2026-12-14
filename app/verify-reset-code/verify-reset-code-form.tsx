"use client";

import { useActionState } from "react";
import { verifyPasswordResetCodeAction } from "@/app/actions/password-reset";

export function VerifyResetCodeForm() {
  const [state, action, pending] = useActionState(verifyPasswordResetCodeAction, undefined);

  return (
    <form action={action} className="mt-8 space-y-5">
      <div className="space-y-2">
        <label className="block text-xs font-semibold tracking-[0.12em] text-[#3d5148]" htmlFor="code">
          SIX-DIGIT CODE
        </label>
        <input
          autoComplete="one-time-code"
          className="h-14 w-full rounded border border-[#cbd4ce] bg-white px-4 text-center text-2xl font-semibold tracking-[0.35em] outline-none focus:border-[#14734b]"
          id="code"
          inputMode="numeric"
          maxLength={6}
          name="code"
          pattern="[0-9]{6}"
          placeholder="000000"
          required
        />
      </div>

      {state?.success && (
        <p aria-live="polite" className="rounded border border-[#bdd8c7] bg-[#eef7f1] px-3 py-3 text-sm text-[#126d47]" role="status">
          {state.success}
        </p>
      )}
      {state?.error && (
        <p aria-live="polite" className="rounded border border-[#e7c7bd] bg-[#fff4ef] px-3 py-3 text-sm text-[#913f2b]" role="alert">
          {state.error}
        </p>
      )}

      <button className="h-12 w-full rounded bg-[#126d47] px-4 text-sm font-semibold text-white disabled:cursor-wait disabled:opacity-70" disabled={pending} type="submit">
        {pending ? "Verifying..." : "Verify code"}
      </button>

      {state?.success && (
        <a className="flex h-11 items-center justify-center rounded border border-[#cbd4ce] text-sm font-semibold text-[#34483d]" href="/reset-password">
          Continue to reset password
        </a>
      )}

      <a className="block text-center text-sm font-semibold text-[#52655b]" href="/forgot-password">
        Request a new code
      </a>
    </form>
  );
}
