export default function BillingLoading() {
  return (
    <div
      aria-label="Loading billing dashboard"
      className="mx-auto max-w-7xl animate-pulse px-4 py-8 sm:px-6 lg:px-10 lg:py-10"
      role="status"
    >
      <div className="h-8 w-64 rounded bg-[#dde6df]" />
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {["bills", "billed", "collected", "balance"].map((item) => (
          <div className="h-24 rounded border border-[#dce4de] bg-white" key={item} />
        ))}
      </div>
      <div className="mt-8 h-64 rounded border border-[#dce4de] bg-white" />
    </div>
  );
}
