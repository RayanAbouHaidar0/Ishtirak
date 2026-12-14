"use client";

import { useActionState } from "react";
import { requestPasswordResetAction } from "@/app/actions/password-reset";

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordResetAction, undefined);

  return (
    <form action={action} className="mt-8 space-y-5">
      <div className="space-y-2">
        <label className="block text-xs font-semibold tracking-[0.12em] text-[#3d5148]" htmlFor="email">
          WORK EMAIL
        </label>
        <input
          autoComplete="email"
          className="h-12 w-full rounded border border-[#cbd4ce] bg-white px-4 text-sm outline-none focus:border-[#14734b] focus:ring-2 focus:ring-[#14734b]/15"
          id="email"
          name="email"
          placeholder="name@company.com"
          required
          type="email"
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
        {pending ? "Sending code..." : "Send verification code"}
      </button>

      {state?.success && (
        <a className="flex h-11 items-center justify-center rounded border border-[#cbd4ce] text-sm font-semibold text-[#34483d]" href="/verify-reset-code">
          Enter verification code
        </a>
      )}

      <a className="block text-center text-sm font-semibold text-[#52655b]" href="/login">
        Back to sign in
      </a>
    </form>
  );
}
