"use client";

import { useActionState, useState } from "react";
import { resetPasswordAction } from "@/app/actions/password-reset";

export function ResetPasswordForm() {
  const [state, action, pending] = useActionState(resetPasswordAction, undefined);
  const [showPassword, setShowPassword] = useState(false);

  return (
    <form action={action} className="mt-8 space-y-5">
      <div>
        <label className="mb-2 block text-xs font-semibold tracking-[0.12em] text-[#3d5148]" htmlFor="password">
          NEW PASSWORD
        </label>
        <div className="relative">
          <input
            autoComplete="new-password"
            className="h-12 w-full rounded border border-[#cbd4ce] bg-white px-4 pr-20 text-sm outline-none focus:border-[#14734b] focus:ring-2 focus:ring-[#14734b]/15"
            id="password"
            minLength={12}
            name="password"
            required
            type={showPassword ? "text" : "password"}
          />
          <button
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-3 my-auto h-8 px-2 text-xs font-semibold text-[#52655b]"
            onClick={() => setShowPassword((value) => !value)}
            type="button"
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
        <p className="mt-2 text-xs text-[#77857d]">At least 12 characters, with uppercase, lowercase, and a number.</p>
      </div>

      <div>
        <label className="mb-2 block text-xs font-semibold tracking-[0.12em] text-[#3d5148]" htmlFor="confirmPassword">
          CONFIRM NEW PASSWORD
        </label>
        <input
          autoComplete="new-password"
          className="h-12 w-full rounded border border-[#cbd4ce] bg-white px-4 text-sm outline-none focus:border-[#14734b] focus:ring-2 focus:ring-[#14734b]/15"
          id="confirmPassword"
          minLength={12}
          name="confirmPassword"
          required
          type={showPassword ? "text" : "password"}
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
        {pending ? "Resetting password..." : "Reset password"}
      </button>

      {state?.success && (
        <a className="flex h-11 items-center justify-center rounded border border-[#cbd4ce] text-sm font-semibold text-[#34483d]" href="/login">
          Return to sign in
        </a>
      )}
    </form>
  );
}
