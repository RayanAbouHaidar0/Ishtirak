import { beforeEach, describe, expect, it, vi } from "vitest";
import { requirePermission } from "@/app/lib/auth/session";
import { prisma } from "@/app/lib/prisma";
import { createStaffAction, deactivateStaffAction, listStaffAction } from "./staff";

vi.mock("@/app/lib/auth/session", () => ({
  requirePermission: vi.fn(),
}));
vi.mock("@/app/lib/prisma", () => ({
  prisma: {
    user: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const requirePermissionMock = vi.mocked(requirePermission);
const findManyMock = vi.mocked(prisma.user.findMany);
const findUniqueMock = vi.mocked(prisma.user.findUnique);
const createMock = vi.mocked(prisma.user.create);

const operator = {
  id: "f1e2d3c4-b5a6-4789-8abc-def012345678",
  name: "Owner",
  email: "owner@example.com",
  role: "OPERATOR" as const,
  sessionVersion: 0,
};

describe("staff account actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermissionMock.mockResolvedValue(operator);
  });

  it("denies unauthorized staff account access", async () => {
    requirePermissionMock.mockRejectedValue(new Error("Forbidden"));

    await expect(listStaffAction()).rejects.toThrow("Forbidden");
    await expect(
      createStaffAction(undefined, new FormData())
    ).rejects.toThrow("Forbidden");
  });

  it("returns staff fields without password hashes", async () => {
    findManyMock.mockResolvedValue([
      {
        id: "staff-1",
        name: "Nadia",
        email: "nadia@example.com",
        role: "OFFICE",
        active: true,
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
      },
    ] as never);

    const result = await listStaffAction();

    expect(result.success).toBe(true);
    expect(result.staff).toEqual([
      {
        id: "staff-1",
        name: "Nadia",
        email: "nadia@example.com",
        role: "OFFICE",
        active: true,
        createdAt: "2026-12-01T00:00:00.000Z",
      },
    ]);
  });

  it("rejects duplicate staff emails", async () => {
    findUniqueMock.mockResolvedValue({ id: "existing" } as never);

    const form = new FormData();
    form.set("name", "Existing Staff");
    form.set("email", "existing@example.com");
    form.set("password", "a-secure-password");
    form.set("role", "OFFICE");

    await expect(createStaffAction(undefined, form)).resolves.toMatchObject({
      error: "That email address is already in use.",
    });
    expect(createMock).not.toHaveBeenCalled();
  });

  it("prevents an operator from deactivating their own account", async () => {
    await expect(
      deactivateStaffAction({ id: operator.id })
    ).resolves.toEqual({
      success: false,
      error: "You cannot deactivate your own account.",
    });
  });

  it("rejects invalid staff form input", async () => {
    const form = new FormData();
    form.set("name", "A");
    form.set("email", "invalid");
    form.set("password", "short");
    form.set("role", "UNKNOWN");

    await expect(createStaffAction(undefined, form)).resolves.toMatchObject({
      error: "Check the account details and password requirements.",
    });
  });
});
