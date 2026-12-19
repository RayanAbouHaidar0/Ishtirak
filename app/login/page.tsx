import { Suspense } from "react";
import { io } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-[#f7f9f7]" />}>
      <LoginContent />
    </Suspense>
  );
}

async function LoginContent() {
  await io();
  if (await getCurrentStaff()) redirect("/dashboard");

  return (
    <main className="grid min-h-screen bg-[#f7f9f7] lg:grid-cols-[minmax(24rem,0.88fr)_minmax(30rem,1.12fr)]">
      <section className="flex min-h-screen flex-col px-6 py-7 sm:px-12 lg:px-[clamp(3rem,8vw,8rem)]">
        <Link aria-label="Ishtirak home" className="flex w-fit items-center gap-3" href="/">
          <span className="flex h-10 w-10 items-center justify-center rounded bg-[#126d47] text-lg font-bold text-white">
            I
          </span>
          <span className="text-[15px] font-bold tracking-[0.16em] text-[#15251d]">
            ISHTIRAK
          </span>
        </Link>

        <div className="mx-auto flex w-full max-w-[390px] flex-1 flex-col justify-center py-16">
          <p className="text-xs font-semibold tracking-[0.16em] text-[#14734b]">
            STAFF ACCESS
          </p>
          <h1 className="mt-3 text-[32px] font-semibold leading-tight text-[#15251d]">
            Welcome back
          </h1>
          <p className="mt-2 text-sm leading-6 text-[#637168]">
            Sign in with your Ishtirak staff account.
          </p>
          <LoginForm />
        </div>

        <p className="text-xs text-[#7b8980]">ISHTIRAK · STAFF PORTAL</p>
      </section>

      <aside className="relative hidden overflow-hidden bg-[#102b20] px-12 py-10 text-white lg:flex lg:flex-col lg:justify-between xl:px-20">
        <div aria-hidden="true" className="login-grid absolute inset-0 opacity-50" />
        <div className="relative flex items-center justify-between text-[11px] font-semibold tracking-[0.14em] text-[#b8c9bf]">
          <span>GENERATOR OPERATIONS</span>
          <span className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#a7d66d]" />
            STAFF SYSTEM
          </span>
        </div>

        <div className="relative mx-auto w-full max-w-[560px] py-12">
          <div className="relative flex aspect-[1.4] items-center justify-center border border-white/10 bg-[#18392b]/60">
            <div className="absolute inset-x-10 top-1/2 h-px bg-white/10" />
            <div className="absolute inset-y-8 left-1/2 w-px bg-white/10" />
            <div className="relative grid h-36 w-36 place-items-center rounded-full border border-[#a7d66d]/50 bg-[#102b20] shadow-[0_0_70px_rgba(167,214,109,0.12)]">
              <div className="grid h-20 w-20 place-items-center rounded-full border border-white/15 text-3xl font-light text-[#c5e692]">
                I
              </div>
            </div>
            <span className="absolute left-[12%] top-[25%] h-2 w-2 rounded-full bg-[#a7d66d]" />
            <span className="absolute right-[18%] top-[32%] h-2 w-2 rounded-full bg-[#e1b45f]" />
            <span className="absolute bottom-[22%] left-[28%] h-2 w-2 rounded-full bg-[#8fc8ad]" />
            <span className="absolute bottom-[28%] right-[22%] h-2 w-2 rounded-full bg-[#a7d66d]" />
            <div className="absolute bottom-5 left-5 text-[10px] tracking-[0.12em] text-white/45">
              OPERATIONAL NETWORK / 01
            </div>
            <div className="absolute right-5 top-5 text-[10px] tracking-[0.12em] text-white/45">
              33.8938 N · 35.5018 E
            </div>
          </div>
          <div className="mt-5 flex items-center justify-between border-t border-white/15 pt-4 text-[10px] tracking-[0.12em] text-white/55">
            <span>ISHTIRAK CONTROL</span>
            <span>LEBANON</span>
          </div>
        </div>

        <p className="relative text-xs text-white/45">
          Reliable service starts with a clear picture.
        </p>
      </aside>
    </main>
  );
}