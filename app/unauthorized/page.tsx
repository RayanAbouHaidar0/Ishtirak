export default function UnauthorizedPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#f3f6f3] px-6 text-center text-[#15251d]">
      <div>
        <p className="text-xs font-semibold tracking-[0.14em] text-[#14734b]">
          ACCESS RESTRICTED
        </p>
        <h1 className="mt-3 text-3xl font-semibold">
          This area is not available to your role.
        </h1>
        <a
          className="mt-6 inline-block text-sm font-semibold text-[#126d47] underline underline-offset-4"
          href="/dashboard"
        >
          Return to dashboard
        </a>
      </div>
    </main>
  );
}