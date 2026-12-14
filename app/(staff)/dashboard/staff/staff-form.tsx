"use client";

import { useActionState, useState } from "react";
import { createStaffAction } from "@/app/actions/staff";

export function StaffForm() {
  const [state, action, pending] = useActionState(createStaffAction, undefined);
  const [showPassword, setShowPassword] = useState(false);

  return (
    <form action={action} className="mt-8 max-w-xl space-y-5">
      <div>
        <label className="mb-2 block text-sm font-medium" htmlFor="name">
          Full name
        </label>
        <input className="h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm outline-none focus:border-[#14734b]" id="name" name="name" required />
      </div>
      <div>
        <label className="mb-2 block text-sm font-medium" htmlFor="email">
          Work email
        </label>
        <input autoComplete="off" className="h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm outline-none focus:border-[#14734b]" id="email" name="email" required type="email" />
      </div>
      <div>
        <label className="mb-2 block text-sm font-medium" htmlFor="password">
          Temporary password
        </label>
        <div className="relative">
          <input autoComplete="new-password" className="h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 pr-20 text-sm outline-none focus:border-[#14734b]" id="password" minLength={12} name="password" required type={showPassword ? "text" : "password"} />
          <button
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-3 my-auto h-8 px-2 text-xs font-bold text-[#64756b]"
            onClick={() => setShowPassword((value) => !value)}
            type="button"
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
        <p className="mt-1 text-xs text-[#637168]">Use at least 12 characters and share it with the staff member securely.</p>
      </div>
      <div>
        <label className="mb-2 block text-sm font-medium" htmlFor="role">
          Role
        </label>
        <select className="h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm outline-none focus:border-[#14734b]" id="role" name="role" required>
          <option value="OFFICE">Office</option>
          <option value="READER">Reader</option>
          <option value="COLLECTOR">Collector</option>
          <option value="OPERATOR">Operator</option>
        </select>
      </div>
      {state?.error && <p aria-live="polite" className="text-sm text-[#913f2b]" role="alert">{state.error}</p>}
      {state?.success && (
        <div aria-live="polite" className="rounded border border-[#bdd8c7] bg-[#eef7f1] p-4" role="status">
          <p className="text-sm font-semibold text-[#126d47]">{state.success}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button
              className="h-9 rounded border border-[#bdd8c7] bg-white px-3 text-sm font-semibold text-[#126d47]"
              onClick={(event) => event.currentTarget.form?.reset()}
              type="button"
            >
              Create another
            </button>
            <a className="flex h-9 items-center rounded bg-[#126d47] px-3 text-sm font-semibold text-white" href="/dashboard/staff">
              Manage staff
            </a>
          </div>
        </div>
      )}
      <button className="h-11 rounded bg-[#126d47] px-5 text-sm font-semibold text-white hover:bg-[#0e5c3b] disabled:opacity-70" disabled={pending} type="submit">
        {pending ? "Creating account..." : "Create account"}
      </button>
    </form>
  );
}