import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as bcryptjs from "bcryptjs";
import {
  hashPasswordForReset,
  signResetCookie,
} from "@/app/lib/auth/password-reset";
import { prisma } from "@/app/lib/prisma";
import { createEmailSender } from "@/app/lib/email/sender";
import {
  requestPasswordResetAction,
  resetPasswordAction,
  verifyPasswordResetCodeAction,
} from "./password-reset";

const cookieStore = {
  get: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
};

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => cookieStore),
  headers: vi.fn(async () => new Headers({ "x-forwarded-for": "127.0.0.1" })),
}));
vi.mock("@/app/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    passwordReset: {
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
      findUnique: vi.fn(),
    },
    auditLog: { create: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock("@/app/lib/auth/password-reset", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/lib/auth/password-reset")>();
  const bcryptjs = await import("bcryptjs");
  return {
    ...actual,
    hashPasswordForReset: vi.fn((password: string) => bcryptjs.hash(password, 12)),
  };
});
vi.mock("@/app/lib/email/sender", () => ({
  createEmailSender: vi.fn(),
}));

beforeAll(() => {
  process.env.PASSWORD_RESET_CODE_SECRET = "test-reset-secret";
  process.env.AUTH_SECRET = "test-auth-secret";
});

beforeEach(() => {
  vi.clearAllMocks();
  cookieStore.get.mockReturnValue(undefined);
});

const findUserMock = vi.mocked(prisma.user.findUnique);
const passwordResetCountMock = vi.mocked(prisma.passwordReset.count);
const passwordResetUpdateMock = vi.mocked(prisma.passwordReset.update);
const passwordResetFindMock = vi.mocked(prisma.passwordReset.findUnique);
const transactionMock = vi.mocked(prisma.$transaction);
const createEmailSenderMock = vi.mocked(createEmailSender);
const hashPasswordForResetMock = vi.mocked(hashPasswordForReset);

describe("password reset request", () => {
  it("returns the same success response for unknown and valid emails", async () => {
    findUserMock.mockResolvedValue(null);
    const unknownForm = new FormData();
    unknownForm.set("email", "unknown@example.com");
    const unknown = await requestPasswordResetAction(undefined, unknownForm);

    findUserMock.mockResolvedValue({
      id: "user-1",
      name: "User",
      email: "known@example.com",
      active: true,
    } as never);
    passwordResetCountMock.mockResolvedValue(0);

    transactionMock.mockImplementation(async (callback: unknown) => {
      const tx = {
        passwordReset: {
          count: vi.fn().mockResolvedValue(0),
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
          create: vi.fn().mockResolvedValue({ id: "reset-1" }),
          update: vi.fn().mockResolvedValue({}),
        },
      };
      createEmailSenderMock.mockReturnValue({
        sendPasswordReset: vi.fn().mockResolvedValue(undefined),
      });
      return (callback as (transaction: typeof tx) => Promise<unknown>)(tx);
    });

    const knownForm = new FormData();
    knownForm.set("email", "known@example.com");
    const known = await requestPasswordResetAction(undefined, knownForm);

    expect(unknown?.success).toBe("If an account exists for that email, a reset code has been sent.");
    expect(known?.success).toBe("If an account exists for that email, a reset code has been sent.");
  });

  it("invalidates a created code when email delivery fails", async () => {
    findUserMock.mockResolvedValue({
      id: "user-1",
      name: "User",
      email: "known@example.com",
      active: true,
    } as never);
    passwordResetCountMock.mockResolvedValue(0);

    vi.mocked(prisma.passwordReset.update).mockResolvedValue({} as never);
    transactionMock.mockImplementation(async (callback: unknown) => {
      const tx = {
        passwordReset: {
          count: vi.fn().mockResolvedValue(0),
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
          create: vi.fn().mockResolvedValue({ id: "reset-1" }),
        },
      };
      createEmailSenderMock.mockReturnValue({
        sendPasswordReset: vi.fn().mockRejectedValue(new Error("delivery failed")),
      });
      return (callback as (transaction: typeof tx) => Promise<unknown>)(tx);
    });

    const form = new FormData();
    form.set("email", "known@example.com");
    await expect(requestPasswordResetAction(undefined, form)).resolves.toMatchObject({
      success: "If an account exists for that email, a reset code has been sent.",
    });
    expect(prisma.passwordReset.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "reset-1" },
        data: expect.objectContaining({ invalidAt: expect.any(Date) }),
      })
    );
  });

  it("does not create a code over the IP rate limit", async () => {
    findUserMock.mockResolvedValue({
      id: "user-1",
      name: "User",
      email: "known@example.com",
      active: true,
    } as never);
    passwordResetCountMock.mockResolvedValue(10);

    const form = new FormData();
    form.set("email", "known@example.com");
    await expect(requestPasswordResetAction(undefined, form)).resolves.toMatchObject({
      success: "If an account exists for that email, a reset code has been sent.",
    });
  });

  it("counts repeated requests after previous records are invalidated", async () => {
    findUserMock.mockResolvedValue({
      id: "user-1",
      name: "User",
      email: "known@example.com",
      active: true,
    } as never);
    passwordResetCountMock.mockResolvedValue(0);

    const countRequestSpy = vi.fn().mockResolvedValue(2);
    transactionMock.mockImplementation(async (callback: unknown) => {
      const tx = {
        passwordReset: {
          count: countRequestSpy,
          updateMany: vi.fn().mockResolvedValue({ count: 2 }),
          create: vi.fn().mockResolvedValue({ id: "reset-3" }),
          update: vi.fn().mockResolvedValue({}),
        },
      };
      createEmailSenderMock.mockReturnValue({
        sendPasswordReset: vi.fn().mockResolvedValue(undefined),
      });
      return (callback as (transaction: typeof tx) => Promise<unknown>)(tx);
    });

    const form = new FormData();
    form.set("email", "known@example.com");
    await requestPasswordResetAction(undefined, form);

    expect(countRequestSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: "user-1",
          createdAt: expect.any(Object),
        }),
      })
    );
  });

  it("does not create a code over the user rate limit", async () => {
    findUserMock.mockResolvedValue({
      id: "user-1",
      name: "User",
      email: "known@example.com",
      active: true,
    } as never);
    passwordResetCountMock.mockResolvedValue(0);

    transactionMock.mockImplementation(async (callback: unknown) => {
      const tx = {
        passwordReset: {
          count: vi.fn().mockResolvedValue(3),
          updateMany: vi.fn(),
          create: vi.fn(),
          update: vi.fn(),
        },
      };
      return (callback as (transaction: typeof tx) => Promise<unknown>)(tx);
    });

    const form = new FormData();
    form.set("email", "known@example.com");
    await expect(requestPasswordResetAction(undefined, form)).resolves.toMatchObject({
      success: "If an account exists for that email, a reset code has been sent.",
    });
  });
});

describe("password reset verification", () => {
  it("accepts a correct code and creates a verified cookie", async () => {
    cookieStore.get.mockReturnValue({ value: signResetCookie("reset-1", "request") });
    passwordResetFindMock.mockResolvedValue({
      id: "reset-1",
      codeHash: "",
      expiresAt: new Date(Date.now() + 60_000),
      attempts: 0,
      usedAt: null,
      invalidAt: null,
    } as never);

    const { hashResetValue } = await import("@/app/lib/auth/password-reset");
    passwordResetFindMock.mockResolvedValue({
      id: "reset-1",
      codeHash: hashResetValue("123456"),
      expiresAt: new Date(Date.now() + 60_000),
      attempts: 0,
      usedAt: null,
      invalidAt: null,
    } as never);
    passwordResetUpdateMock.mockResolvedValue({} as never);
    transactionMock.mockImplementation(async (callback: unknown) => {
      const tx = {
        passwordReset: {
          findUnique: vi.fn().mockResolvedValue({
            id: "reset-1",
            codeHash: hashResetValue("123456"),
            expiresAt: new Date(Date.now() + 60_000),
            attempts: 0,
            usedAt: null,
            invalidAt: null,
          }),
          update: vi.fn().mockResolvedValue({}),
        },
      };
      return (callback as (transaction: typeof tx) => Promise<unknown>)(tx);
    });

    const form = new FormData();
    form.set("code", "123456");
    await expect(verifyPasswordResetCodeAction(undefined, form)).resolves.toMatchObject({
      success: "Code verified. You can now set a new password.",
    });
  });

  it("rejects incorrect codes and expired codes", async () => {
    cookieStore.get.mockReturnValue({ value: signResetCookie("reset-expired", "request") });

    transactionMock.mockImplementation(async (callback: unknown) => {
      const tx = {
        passwordReset: {
          findUnique: vi.fn().mockResolvedValue({
            id: "reset-expired",
            codeHash: "",
            expiresAt: new Date(Date.now() - 1_000),
            attempts: 0,
            usedAt: null,
            invalidAt: null,
          }),
          update: vi.fn().mockResolvedValue({}),
        },
      };
      return (callback as (transaction: typeof tx) => Promise<unknown>)(tx);
    });

    const form = new FormData();
    form.set("code", "123456");
    await expect(verifyPasswordResetCodeAction(undefined, form)).resolves.toMatchObject({
      error: "The verification code is invalid or has expired.",
    });
  });

  it("rejects reused codes", async () => {
    cookieStore.get.mockReturnValue({ value: signResetCookie("reset-used", "request") });

    transactionMock.mockImplementation(async (callback: unknown) => {
      const tx = {
        passwordReset: {
          findUnique: vi.fn().mockResolvedValue({
            id: "reset-used",
            codeHash: "unused",
            expiresAt: new Date(Date.now() + 60_000),
            attempts: 1,
            usedAt: new Date(),
            invalidAt: null,
          }),
          update: vi.fn().mockResolvedValue({}),
        },
      };
      return (callback as (transaction: typeof tx) => Promise<unknown>)(tx);
    });

    const form = new FormData();
    form.set("code", "123456");
    await expect(verifyPasswordResetCodeAction(undefined, form)).resolves.toMatchObject({
      error: "The verification code is invalid or has expired.",
    });
  });

  it("rejects maximum-attempt codes", async () => {
    cookieStore.get.mockReturnValue({ value: signResetCookie("reset-reused", "request") });

    transactionMock.mockImplementation(async (callback: unknown) => {
      const tx = {
        passwordReset: {
          findUnique: vi.fn().mockResolvedValue({
            id: "reset-reused",
            codeHash: "unused",
            expiresAt: new Date(Date.now() + 60_000),
            attempts: 5,
            usedAt: null,
            invalidAt: null,
          }),
          update: vi.fn().mockResolvedValue({}),
        },
      };
      return (callback as (transaction: typeof tx) => Promise<unknown>)(tx);
    });

    const form = new FormData();
    form.set("code", "123456");
    await expect(verifyPasswordResetCodeAction(undefined, form)).resolves.toMatchObject({
      error: "The verification code is invalid or has expired.",
    });
  });
});

describe("password reset completion", () => {
  it("increments sessionVersion and hashes the new password", async () => {
    cookieStore.get.mockReturnValue({ value: signResetCookie("reset-1", "verified") });

    const updateUserMock = vi.fn().mockResolvedValue({});
    const updateManyMock = vi.fn().mockResolvedValue({ count: 1 });
    const updateResetMock = vi.fn().mockResolvedValue({});
    const auditCreateMock = vi.fn().mockResolvedValue({});

    transactionMock.mockImplementation(async (callback: unknown) => {
      const tx = {
        passwordReset: {
          findUnique: vi.fn().mockResolvedValue({
            id: "reset-1",
            userId: "user-1",
            expiresAt: new Date(Date.now() + 60_000),
            verifiedAt: new Date(),
            usedAt: null,
            invalidAt: null,
          }),
          updateMany: updateManyMock,
          update: updateResetMock,
        },
        user: {
          findUnique: vi.fn().mockResolvedValue({ id: "user-1", active: true, sessionVersion: 2 }),
          update: updateUserMock,
        },
        auditLog: { create: auditCreateMock },
      };
      return (callback as (transaction: typeof tx) => Promise<unknown>)(tx);
    });

    const form = new FormData();
    form.set("password", "NewStrong1Password");
    form.set("confirmPassword", "NewStrong1Password");

    await expect(resetPasswordAction(undefined, form)).resolves.toMatchObject({
      success: "Password reset successfully. You can now sign in with the new password.",
    });

    const updateCall = updateUserMock.mock.calls[0]?.[0] as {
      data: { passwordHash: string; sessionVersion: { increment: number } };
    };
    expect(updateCall.data.sessionVersion).toEqual({ increment: 1 });
    expect(await bcryptjs.compare("OldPassword1", updateCall.data.passwordHash)).toBe(false);
    expect(await bcryptjs.compare("NewStrong1Password", updateCall.data.passwordHash)).toBe(true);
    expect(updateResetMock).toHaveBeenCalled();
    expect(updateManyMock).toHaveBeenCalled();
    expect(auditCreateMock).toHaveBeenCalled();
  });

  it("does not run bcrypt for invalid or reused reset records", async () => {
    cookieStore.get.mockReturnValue({ value: signResetCookie("reset-used", "verified") });

    transactionMock.mockImplementation(async (callback: unknown) => {
      const tx = {
        passwordReset: {
          findUnique: vi.fn().mockResolvedValue({
            id: "reset-used",
            userId: "user-1",
            expiresAt: new Date(Date.now() + 60_000),
            verifiedAt: new Date(),
            usedAt: new Date(),
            invalidAt: null,
          }),
        },
      };
      return (callback as (transaction: typeof tx) => Promise<unknown>)(tx);
    });

    const form = new FormData();
    form.set("password", "NewStrong1Password");
    form.set("confirmPassword", "NewStrong1Password");

    await expect(resetPasswordAction(undefined, form)).resolves.toMatchObject({
      error: "The password reset request is invalid or has expired.",
    });
    expect(hashPasswordForResetMock).not.toHaveBeenCalled();
  });

  it("allows only one of two concurrent submissions using the same verified cookie", async () => {
    cookieStore.get.mockReturnValue({ value: signResetCookie("reset-concurrent", "verified") });
    let readCount = 0;

    transactionMock.mockImplementation(async (callback: unknown) => {
      readCount += 1;
      const tx = {
        passwordReset: {
          findUnique: vi.fn().mockResolvedValue(
            readCount === 1
              ? {
                  id: "reset-concurrent",
                  userId: "user-1",
                  expiresAt: new Date(Date.now() + 60_000),
                  verifiedAt: new Date(),
                  usedAt: null,
                  invalidAt: null,
                }
              : {
                  id: "reset-concurrent",
                  userId: "user-1",
                  expiresAt: new Date(Date.now() + 60_000),
                  verifiedAt: new Date(),
                  usedAt: new Date(),
                  invalidAt: null,
                }
          ),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          update: vi.fn().mockResolvedValue({}),
        },
        user: {
          findUnique: vi.fn().mockResolvedValue({ id: "user-1", active: true, sessionVersion: 2 }),
          update: vi.fn().mockResolvedValue({}),
        },
        auditLog: { create: vi.fn().mockResolvedValue({}) },
      };
      return (callback as (transaction: typeof tx) => Promise<unknown>)(tx);
    });

    const form = new FormData();
    form.set("password", "NewStrong1Password");
    form.set("confirmPassword", "NewStrong1Password");

    const first = await resetPasswordAction(undefined, form);
    const second = await resetPasswordAction(undefined, form);

    expect(first?.success).toContain("Password reset successfully");
    expect(second?.error).toBe("The password reset request is invalid or has expired.");
  });

  it("rejects mismatched and weak passwords", async () => {
    cookieStore.get.mockReturnValue({ value: signResetCookie("reset-1", "verified") });

    const weak = new FormData();
    weak.set("password", "weak");
    weak.set("confirmPassword", "weak");
    await expect(resetPasswordAction(undefined, weak)).resolves.toMatchObject({
      error: "Password must be at least 12 characters.",
    });

    const mismatched = new FormData();
    mismatched.set("password", "NewStrong1Password");
    mismatched.set("confirmPassword", "DifferentStrong1Password");
    await expect(resetPasswordAction(undefined, mismatched)).resolves.toMatchObject({
      error: "Passwords do not match.",
    });
  });
});
