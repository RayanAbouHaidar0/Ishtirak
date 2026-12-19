import { io } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { StaffForm } from "../staff-form";

export default async function CreateStaffPage() {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "staff:manage")) redirect("/unauthorized");

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <div className="mb-8">
        <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">OPERATOR ACCOUNT</p>
        <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">Create New Account</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#637168]">
          Add a staff member and assign the role that matches their Ishtirak responsibilities.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,520px)_minmax(220px,320px)]">
        <section className="rounded border border-[#dce4de] bg-white p-5 sm:p-7" aria-labelledby="account-form-heading">
          <h2 id="account-form-heading" className="text-base font-semibold text-[#15251d]">
            Account details
          </h2>
          <div className="mt-6">
            <StaffForm />
          </div>
        </section>

        <aside className="h-fit rounded border border-[#dce4de] bg-[#eef3ef] p-5">
          <h2 className="text-sm font-semibold text-[#34483d]">Before you create the account</h2>
          <ul className="mt-3 space-y-3 text-sm leading-6 text-[#637168]">
            <li>Use the staff member&apos;s valid work email.</li>
            <li>Share the temporary password securely.</li>
            <li>Choose only the role they need to perform their work.</li>
          </ul>
        </aside>
      </div>
    </div>
  );
}
