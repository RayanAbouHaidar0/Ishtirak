"use client";

import { useActionState, useState } from "react";
import { loginAction } from "@/app/actions/auth";

export function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, undefined);
  const [showPassword, setShowPassword] = useState(false);

  return (
    <form action={action} className="mt-9 space-y-6">
      <div className="space-y-2">
        <label
          className="block text-xs font-semibold tracking-[0.12em] text-[#3d5148]"
          htmlFor="email"
        >
          WORK EMAIL
        </label>
        <input
          autoComplete="username"
          className="h-12 w-full rounded border border-[#cbd4ce] bg-white px-4 text-sm text-[#16251e] outline-none transition focus:border-[#14734b] focus:ring-2 focus:ring-[#14734b]/15"
          id="email"
          name="email"
          placeholder="name@company.com"
          required
          type="email"
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label
            className="block text-xs font-semibold tracking-[0.12em] text-[#3d5148]"
            htmlFor="password"
          >
            PASSWORD
          </label>
        </div>
        <div className="relative">
          <input
            autoComplete="current-password"
            className="h-12 w-full rounded border border-[#cbd4ce] bg-white px-4 pr-20 text-sm text-[#16251e] outline-none transition focus:border-[#14734b] focus:ring-2 focus:ring-[#14734b]/15"
            id="password"
            name="password"
            required
            type={showPassword ? "text" : "password"}
          />
          <button
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-3 my-auto h-8 px-2 text-xs font-semibold text-[#52655b] hover:text-[#126d47] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14734b]"
            onClick={() => setShowPassword((visible) => !visible)}
            type="button"
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
      </div>

      <a
        className="block text-right text-sm font-semibold text-[#52655b] hover:text-[#126d47]"
        href="/forgot-password"
      >
        Forgot password?
      </a>

      {state?.error && (
        <p
          aria-live="polite"
          className="rounded border border-[#e7c7bd] bg-[#fff4ef] px-3 py-2.5 text-sm text-[#913f2b]"
          role="alert"
        >
          {state.error}
        </p>
      )}

      <button
        className="flex h-12 w-full items-center justify-center gap-2 rounded bg-[#126d47] px-4 text-sm font-semibold text-white transition hover:bg-[#0e5c3b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#126d47] disabled:cursor-wait disabled:opacity-70"
        disabled={pending}
        type="submit"
      >
        {pending ? "Signing in..." : "Sign in"}
        {!pending && <span aria-hidden="true">&#8594;</span>}
      </button>
    </form>
  );
}