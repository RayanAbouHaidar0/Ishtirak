export default function Loading() {
  return (
    <div aria-label="Loading payments" className="mx-auto max-w-7xl animate-pulse px-4 py-8 sm:px-6 lg:px-10" role="status">
      <div className="h-8 w-64 rounded bg-[#dde6df]" />
      <div className="mt-6 h-48 rounded border border-[#dce4de] bg-white" />
      <div className="mt-5 h-64 rounded border border-[#dce4de] bg-white" />
    </div>
  );
}
