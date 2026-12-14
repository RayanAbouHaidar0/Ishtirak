export default function SubscribersLoading() {
  return (
    <div aria-label="Loading subscriber directory" className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-10" role="status">
      <div className="h-7 w-64 animate-pulse rounded bg-[#dde6df]" />
      <div className="mt-3 h-4 w-80 max-w-full animate-pulse rounded bg-[#e7ece8]" />
      <div className="mt-8 h-20 animate-pulse rounded border border-[#dce4de] bg-white" />
      <div className="mt-4 h-72 animate-pulse rounded border border-[#dce4de] bg-white" />
    </div>
  );
}
