"use client";

import { startTransition, useMemo, useState } from "react";
import type { StaffListItem } from "@/app/actions/staff";
import { deactivateStaffAction } from "@/app/actions/staff";

const roleOptions = ["ALL", "OPERATOR", "OFFICE", "READER", "COLLECTOR"] as const;

export function filterStaffMembers(
  staff: StaffListItem[],
  search: string,
  role: (typeof roleOptions)[number]
) {
  const query = search.trim().toLowerCase();
  return staff.filter((member) => {
    const matchesSearch =
      query === "" ||
      member.name.toLowerCase().includes(query) ||
      member.email.toLowerCase().includes(query);
    const matchesRole = role === "ALL" || member.role === role;
    return matchesSearch && matchesRole;
  });
}

export function StaffDirectory({
  staff,
  currentUserId,
}: {
  staff: StaffListItem[];
  currentUserId: string;
}) {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState<(typeof roleOptions)[number]>("ALL");
  const [members, setMembers] = useState(staff);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filteredStaff = useMemo(
    () => filterStaffMembers(members, search, role),
    [members, role, search]
  );

  async function deactivateMember(id: string) {
    setPendingId(id);
    setMessage(null);
    setError(null);

    startTransition(async () => {
      const result = await deactivateStaffAction({ id });
      if (result.success) {
        setMembers((current) =>
          current.map((member) =>
            member.id === id ? { ...member, active: false } : member
          )
        );
        setMessage(result.message);
      } else {
        setError(result.error);
      }
      setPendingId(null);
      setConfirmId(null);
    });
  }

  const confirmingMember = members.find((member) => member.id === confirmId);

  return (
    <div>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row">
        <div className="flex-1">
          <label className="sr-only" htmlFor="staff-search">
            Search staff
          </label>
          <input
            className="h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm outline-none focus:border-[#14734b] focus:ring-2 focus:ring-[#14734b]/10"
            id="staff-search"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name or email"
            type="search"
            value={search}
          />
        </div>
        <div className="sm:w-48">
          <label className="sr-only" htmlFor="staff-role">
            Filter by role
          </label>
          <select
            className="h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm outline-none focus:border-[#14734b]"
            id="staff-role"
            onChange={(event) =>
              setRole(event.target.value as (typeof roleOptions)[number])
            }
            value={role}
          >
            {roleOptions.map((option) => (
              <option key={option} value={option}>
                {option === "ALL" ? "All roles" : option}
              </option>
            ))}
          </select>
        </div>
      </div>

      {message && <p aria-live="polite" className="mb-4 rounded border border-[#bdd8c7] bg-[#eef7f1] px-3 py-2.5 text-sm text-[#126d47]" role="status">{message}</p>}
      {error && <p aria-live="polite" className="mb-4 rounded border border-[#edcbbf] bg-[#fff5ef] px-3 py-2.5 text-sm text-[#8d4633]" role="alert">{error}</p>}

      {filteredStaff.length === 0 ? (
        <div className="rounded border border-dashed border-[#cfdad3] bg-[#f8faf8] px-6 py-12 text-center">
          <p className="text-sm font-semibold text-[#34483d]">No staff members found</p>
          <p className="mt-1 text-sm text-[#77857d]">
            Try another search or role filter.
          </p>
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded border border-[#dce4de] md:block">
            <table className="w-full border-collapse text-left">
              <thead className="bg-[#eef3ef] text-[11px] font-bold tracking-[0.08em] text-[#627269]">
                <tr>
                  <th className="px-4 py-3">NAME</th>
                  <th className="px-4 py-3">EMAIL</th>
                  <th className="px-4 py-3">ROLE</th>
                  <th className="px-4 py-3">STATUS</th>
                  <th className="px-4 py-3">CREATED</th>
                  <th className="px-4 py-3">ACTION</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1ee] bg-white">
                {filteredStaff.map((member) => (
                  <tr key={member.id}>
                    <td className="px-4 py-4 text-sm font-semibold text-[#1b2d22]">{member.name}</td>
                    <td className="px-4 py-4 text-sm text-[#52655b]">{member.email}</td>
                    <td className="px-4 py-4 text-sm text-[#52655b]">{member.role}</td>
                    <td className="px-4 py-4">
                      <span className={`inline-flex rounded px-2 py-1 text-xs font-bold ${member.active ? "bg-[#e7f2eb] text-[#126d47]" : "bg-[#f1ece8] text-[#76645a]"}`}>
                        {member.active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-sm text-[#52655b]">
                      {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(member.createdAt))}
                    </td>
                    <td className="px-4 py-4">
                      {member.active && member.id !== currentUserId ? (
                        <button
                          className="rounded border border-[#d8bdb2] px-3 py-1.5 text-xs font-bold text-[#8d4633] hover:bg-[#fff5ef] disabled:opacity-60"
                          disabled={pendingId === member.id}
                          onClick={() => setConfirmId(member.id)}
                          type="button"
                        >
                          {pendingId === member.id ? "Deactivating..." : "Deactivate"}
                        </button>
                      ) : (
                        <span className="text-xs text-[#839087]">No action</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-3 md:hidden">
            {filteredStaff.map((member) => (
              <article key={member.id} className="rounded border border-[#dce4de] bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-semibold text-[#1b2d22]">{member.name}</h2>
                    <p className="mt-1 break-all text-sm text-[#52655b]">{member.email}</p>
                  </div>
                  <span className={`shrink-0 rounded px-2 py-1 text-xs font-bold ${member.active ? "bg-[#e7f2eb] text-[#126d47]" : "bg-[#f1ece8] text-[#76645a]"}`}>
                    {member.active ? "Active" : "Inactive"}
                  </span>
                </div>
                {member.active && member.id !== currentUserId && (
                  <button
                    className="mt-4 h-9 w-full rounded border border-[#d8bdb2] text-xs font-bold text-[#8d4633] disabled:opacity-60"
                    disabled={pendingId === member.id}
                    onClick={() => setConfirmId(member.id)}
                    type="button"
                  >
                    Deactivate account
                  </button>
                )}

                <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <dt className="font-bold text-[#839087]">ROLE</dt>
                    <dd className="mt-1 text-[#52655b]">{member.role}</dd>
                  </div>
                  <div>
                    <dt className="font-bold text-[#839087]">CREATED</dt>
                    <dd className="mt-1 text-[#52655b]">
                      {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(member.createdAt))}
                    </dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        </>
      )}

      {confirmingMember && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-[#15251d]/35 px-4" role="dialog" aria-modal="true" aria-labelledby="deactivate-title">
          <div className="w-full max-w-md rounded border border-[#dce4de] bg-white p-5 shadow-xl">
            <h2 id="deactivate-title" className="text-lg font-semibold text-[#15251d]">Deactivate staff account?</h2>
            <p className="mt-2 text-sm leading-6 text-[#637168]">
              {confirmingMember.name} will no longer be able to sign in. Historical records will remain unchanged.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                className="h-10 rounded border border-[#dce4de] px-4 text-sm font-semibold text-[#52655b]"
                onClick={() => setConfirmId(null)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="h-10 rounded bg-[#9a4b38] px-4 text-sm font-semibold text-white disabled:opacity-60"
                disabled={pendingId === confirmingMember.id}
                onClick={() => void deactivateMember(confirmingMember.id)}
                type="button"
              >
                Deactivate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
