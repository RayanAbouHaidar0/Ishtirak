import { beforeEach, describe, expect, it, vi } from "vitest";
import { logoutAction } from "./auth";
import { signOut } from "@/auth";

vi.mock("@/auth", () => ({
  signIn: vi.fn(),
  signOut: vi.fn(),
}));

describe("logoutAction", () => {
  beforeEach(() => vi.clearAllMocks());

  it("uses Auth.js sign-out and returns staff to the login page", async () => {
    await logoutAction();

    expect(signOut).toHaveBeenCalledWith({ redirectTo: "/login" });
  });
});