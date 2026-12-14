import Link from "next/link";
import { ResetPasswordForm } from "./reset-password-form";

export default function ResetPasswordPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#f7f9f7] px-4 py-10">
      <section className="w-full max-w-md rounded border border-[#dce4de] bg-white p-6 sm:p-8">
        <Link aria-label="Ishtirak home" className="flex w-fit items-center gap-3" href="/">
          <span className="grid h-10 w-10 place-items-center rounded bg-[#126d47] text-lg font-bold text-white">I</span>
          <span className="text-[15px] font-bold tracking-[0.16em] text-[#15251d]">ISHTIRAK</span>
        </Link>
        <p className="mt-8 text-xs font-semibold tracking-[0.14em] text-[#14734b]">PASSWORD RECOVERY</p>
        <h1 className="mt-2 text-3xl font-semibold text-[#15251d]">Set new password</h1>
        <p className="mt-2 text-sm leading-6 text-[#637168]">Choose a strong password you have not used for this account.</p>
        <ResetPasswordForm />
      </section>
    </main>
  );
}
