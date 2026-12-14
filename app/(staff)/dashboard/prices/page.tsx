import { io } from "next/cache";
import { redirect } from "next/navigation";
import { listPricesAction } from "@/app/actions/prices";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { hasPermission } from "@/app/lib/auth/permissions";
import { PriceForm } from "./price-form";

export default async function PriceManagementPage() {
  await io();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!hasPermission(staff.role, "tariffs:manage")) redirect("/unauthorized");

  const result = await listPricesAction();

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <div className="mb-8">
        <p className="text-xs font-bold tracking-[0.14em] text-[#14734b]">OPERATOR PRICING</p>
        <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">Price Management</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[#637168]">
          Review and update electricity tariff values. Existing bills retain their snapshot values even when future prices change.
        </p>
      </div>

      {!result.success ? (
        <div className="rounded border border-[#edcbbf] bg-[#fff5ef] px-4 py-3 text-sm text-[#8d4633]" role="alert">
          {result.error}
        </div>
      ) : result.tariffs?.length ? (
        <div className="grid gap-5">
          {result.tariffs.map((tariff) => (
            <PriceForm key={tariff.id} tariff={tariff} />
          ))}
        </div>
      ) : (
        <div className="rounded border border-dashed border-[#cfdad3] bg-[#f8faf8] px-6 py-12 text-center">
          <p className="text-sm font-semibold text-[#34483d]">No tariffs configured</p>
          <p className="mt-1 text-sm text-[#77857d]">A billing tariff must be added before prices can be managed here.</p>
        </div>
      )}
    </div>
  );
}
