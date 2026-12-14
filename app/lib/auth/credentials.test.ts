import { describe, expect, it, vi } from "vitest";
import { UserRole } from "@/app/generated/prisma/enums";
import {
  authenticateCredentials,
  type StaffUser,
} from "./credentials";

const staffUser = {
  id: "staff-1",
  name: "Nadia",
  email: "nadia@example.com",
  role: UserRole.OPERATOR,
  active: true,
  sessionVersion: 0,
  passwordHash: "stored-hash",
};

function makeDependencies(
  overrides: Partial<{
    isLocked: () => Promise<boolean>;
    findUserByEmail: () => Promise<typeof staffUser | null>;
    getDummyPasswordHash: () => Promise<string>;
    verifyPassword: () => Promise<boolean>;
    recordFailure: () => Promise<void>;
    clearFailures: () => Promise<void>;
  }> = {}
) {
  return {
    isLocked: vi.fn(overrides.isLocked ?? (async () => false)),
    findUserByEmail: vi.fn(
      overrides.findUserByEmail ?? (async () => staffUser)
    ),
    getDummyPasswordHash: vi.fn(
      overrides.getDummyPasswordHash ?? (async () => "dummy-hash")
    ),
    verifyPassword: vi.fn(overrides.verifyPassword ?? (async () => true)),
    recordFailure: vi.fn(overrides.recordFailure ?? (async () => undefined)),
    clearFailures: vi.fn(overrides.clearFailures ?? (async () => undefined)),
  };
}

describe("authenticateCredentials", () => {
  it("returns only safe staff fields for valid credentials", async () => {
    const dependencies = makeDependencies();

    const result = await authenticateCredentials(
      { email: " NADIA@example.com ", password: "correct horse" },
      dependencies
    );

    expect(result).toEqual<StaffUser>({
      id: "staff-1",
      name: "Nadia",
      email: "nadia@example.com",
      role: UserRole.OPERATOR,
      sessionVersion: 0,
    });
    expect(result).not.toHaveProperty("passwordHash");
    expect(dependencies.clearFailures).toHaveBeenCalledWith(
      "nadia@example.com"
    );
  });

  it("rejects an incorrect password with no user details", async () => {
    const dependencies = makeDependencies({
      verifyPassword: async () => false,
    });

    await expect(
      authenticateCredentials(
        { email: staffUser.email, password: "wrong" },
        dependencies
      )
    ).resolves.toBeNull();
    expect(dependencies.recordFailure).toHaveBeenCalledWith(staffUser.email);
  });

  it("checks a dummy hash for an unknown email and rejects it", async () => {
    const dependencies = makeDependencies({
      findUserByEmail: async () => null,
    });

    await expect(
      authenticateCredentials(
        { email: "unknown@example.com", password: "wrong" },
        dependencies
      )
    ).resolves.toBeNull();
    expect(dependencies.verifyPassword).toHaveBeenCalledWith(
      "wrong",
      "dummy-hash"
    );
  });

  it("rejects inactive accounts even when the password matches", async () => {
    const dependencies = makeDependencies({
      findUserByEmail: async () => ({ ...staffUser, active: false }),
    });

    await expect(
      authenticateCredentials(
        { email: staffUser.email, password: "correct" },
        dependencies
      )
    ).resolves.toBeNull();
  });

  it("rejects invalid input before querying the user store", async () => {
    const dependencies = makeDependencies();

    await expect(
      authenticateCredentials(
        { email: "not-an-email", password: "" },
        dependencies
      )
    ).resolves.toBeNull();
    expect(dependencies.findUserByEmail).not.toHaveBeenCalled();
  });
});