export default function SubscriptionsLoading() {
  return (
    <div aria-label="Loading subscriptions" className="mx-auto max-w-7xl animate-pulse px-4 py-8 sm:px-6 lg:px-10 lg:py-10" role="status">
      <div className="h-8 w-64 rounded bg-[#dce4de]" />
      <div className="mt-3 h-4 max-w-xl rounded bg-[#e6ece8]" />
      <div className="mt-8 h-20 rounded border border-[#dce4de] bg-white" />
      <div className="mt-4 h-72 rounded border border-[#dce4de] bg-white" />
    </div>
  );
}
