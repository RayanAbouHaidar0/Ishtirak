import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { UserRole } from "@/app/generated/prisma/enums";
import type { Session } from "next-auth";
import { auth } from "@/auth";
import { prisma } from "@/app/lib/prisma";
import { AuthorizationError, requirePermission } from "./session";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/app/lib/prisma", () => ({
  prisma: { user: { findUnique: vi.fn() } },
}));

const authMock = auth as unknown as Mock<() => Promise<Session | null>>;
const findUserMock = vi.mocked(prisma.user.findUnique);

describe("server-side authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated access", async () => {
    authMock.mockResolvedValue(null);

    await expect(requirePermission("dashboard:view")).rejects.toMatchObject({
      status: 401,
    });
    expect(findUserMock).not.toHaveBeenCalled();
  });

  it("checks the current database role before granting access", async () => {
    authMock.mockResolvedValue({
      user: { id: "staff-1", name: "Sam", email: "sam@example.com", sessionVersion: 0 },
      expires: "2030-01-01",
    });
    findUserMock.mockResolvedValue({
      id: "staff-1",
      name: "Sam",
      email: "sam@example.com",
      role: UserRole.OPERATOR,
      active: true,
      sessionVersion: 0,
    } as never);

    await expect(requirePermission("staff:manage")).resolves.toMatchObject({
      id: "staff-1",
      role: UserRole.OPERATOR,
    });
  });

  it("rejects roles without the requested permission", async () => {
    authMock.mockResolvedValue({
      user: { id: "staff-2", name: "Lee", email: "lee@example.com", sessionVersion: 0 },
      expires: "2030-01-01",
    });
    findUserMock.mockResolvedValue({
      id: "staff-2",
      name: "Lee",
      email: "lee@example.com",
      role: UserRole.COLLECTOR,
      active: true,
      sessionVersion: 0,
    } as never);

    await expect(requirePermission("payments:delete")).rejects.toBeInstanceOf(
      AuthorizationError
    );
  });

  it("rejects an existing JWT after its sessionVersion changes", async () => {
    authMock.mockResolvedValue({
      user: {
        id: "staff-4",
        name: "Morgan",
        email: "morgan@example.com",
        sessionVersion: 1,
      },
      expires: "2030-01-01",
    });
    findUserMock.mockResolvedValue({
      id: "staff-4",
      name: "Morgan",
      email: "morgan@example.com",
      role: UserRole.OPERATOR,
      active: true,
      sessionVersion: 2,
    } as never);

    await expect(requirePermission("dashboard:view")).rejects.toMatchObject({
      status: 401,
    });
  });

  it("rejects a user who became inactive after the session was issued", async () => {
    authMock.mockResolvedValue({
      user: { id: "staff-3", name: "Jo", email: "jo@example.com", sessionVersion: 0 },
      expires: "2030-01-01",
    });
    findUserMock.mockResolvedValue({
      id: "staff-3",
      name: "Jo",
      email: "jo@example.com",
      role: UserRole.OPERATOR,
      active: false,
      sessionVersion: 0,
    } as never);

    await expect(requirePermission("dashboard:view")).rejects.toMatchObject({
      status: 401,
    });
  });
});