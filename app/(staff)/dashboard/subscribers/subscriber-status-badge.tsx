export function SubscriberStatusBadge({
  status,
}: {
  status: "ACTIVE" | "INACTIVE";
}) {
  const active = status === "ACTIVE";
  return (
    <span className={`inline-flex shrink-0 rounded px-2 py-1 text-xs font-bold ${active ? "bg-[#e7f2eb] text-[#126d47]" : "bg-[#f1ece8] text-[#76645a]"}`}>
      {active ? "Active" : "Inactive"}
    </span>
  );
}
