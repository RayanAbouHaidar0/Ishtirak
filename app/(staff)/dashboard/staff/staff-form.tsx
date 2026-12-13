"use client";

import { useActionState } from "react";
import { createStaffAction } from "@/app/actions/staff";

export function StaffForm() {
  const [state, action, pending] = useActionState(createStaffAction, undefined);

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
        <input autoComplete="new-password" className="h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm outline-none focus:border-[#14734b]" id="password" minLength={12} name="password" required type="password" />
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
      {state?.success && <p aria-live="polite" className="text-sm text-[#126d47]" role="status">{state.success}</p>}
      <button className="h-11 rounded bg-[#126d47] px-5 text-sm font-semibold text-white hover:bg-[#0e5c3b] disabled:opacity-70" disabled={pending} type="submit">
        {pending ? "Creating..." : "Create staff account"}
      </button>
    </form>
  );
}