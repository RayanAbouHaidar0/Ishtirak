import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/staff", () => ({
  deactivateStaffAction: vi.fn(),
}));
import type { StaffListItem } from "@/app/actions/staff";
import { filterStaffMembers } from "./staff-directory";

const staff: StaffListItem[] = [
  {
    id: "1",
    name: "Nadia Haddad",
    email: "nadia@example.com",
    role: "OPERATOR",
    active: true,
    createdAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "2",
    name: "Sam Office",
    email: "sam@example.com",
    role: "OFFICE",
    active: false,
    createdAt: "2026-12-02T00:00:00.000Z",
  },
];

describe("staff directory filtering", () => {
  it("searches names and email addresses", () => {
    expect(filterStaffMembers(staff, "nadia", "ALL")).toHaveLength(1);
    expect(filterStaffMembers(staff, "sam@", "ALL")).toHaveLength(1);
  });

  it("filters by role and combines with search", () => {
    expect(filterStaffMembers(staff, "", "OFFICE")).toEqual([staff[1]]);
    expect(filterStaffMembers(staff, "nadia", "OFFICE")).toEqual([]);
  });
});
