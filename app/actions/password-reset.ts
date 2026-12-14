"use server";

import { cookies, headers } from "next/headers";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { createEmailSender } from "@/app/lib/email/sender";
import {
  generateResetCode,
  hashPasswordForReset,
  getTrustedResetIp,
  hashResetIp,
  hashResetValue,
  readResetCookie,
  resetCodesEqual,
  RESET_CODE_TTL_MINUTES,
  RESET_IP_LIMIT,
  RESET_REQUEST_COOKIE,
  RESET_REQUEST_LIMIT,
  RESET_REQUEST_MAX_ATTEMPTS,
  RESET_VERIFIED_COOKIE,
  signResetCookie,
} from "@/app/lib/auth/password-reset";

export type PasswordResetState =
  | { success?: string; error?: string }
  | undefined;

const emailSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
});

const codeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, "Enter the six-digit code."),
});

const passwordSchema = z
  .string()
  .min(12, "Password must be at least 12 characters.")
  .max(72, "Password must be 72 characters or fewer.")
  .regex(/[a-z]/, "Password must contain a lowercase letter.")
  .regex(/[A-Z]/, "Password must contain an uppercase letter.")
  .regex(/[0-9]/, "Password must contain a number.");

const resetSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

let lastResetCleanupAt = 0;

async function cleanupExpiredResetRecords(now: Date) {
  const cleanupIntervalMs = 60 * 60 * 1000;
  if (now.getTime() - lastResetCleanupAt < cleanupIntervalMs) return;
  lastResetCleanupAt = now.getTime();

  const retentionCutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  await prisma.passwordReset.deleteMany({
    where: {
      OR: [
        { expiresAt: { lt: retentionCutoff } },
        { usedAt: { lt: retentionCutoff } },
        { invalidAt: { lt: retentionCutoff } },
      ],
    },
  });
}

export async function requestPasswordResetAction(
  _previousState: PasswordResetState,
  formData: FormData
): Promise<PasswordResetState> {
  const parsed = emailSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return { success: "If an account exists for that email, a reset code has been sent." };
  }

  const requestHeaders = await headers();
  const ip = getTrustedResetIp(requestHeaders) ?? "unknown";
  const ipHash = hashResetIp(ip);
  const now = new Date();
  const windowStart = new Date(now.getTime() - 15 * 60 * 1000);

  try {
    await cleanupExpiredResetRecords(now);
    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: { id: true, name: true, email: true, active: true },
    });

    if (user?.active) {
      const ipRequests = await prisma.passwordReset.count({
        where: { requestIp: ipHash, createdAt: { gte: windowStart } },
      });
      if (ipRequests >= RESET_IP_LIMIT) {
        return { success: "If an account exists for that email, a reset code has been sent." };
      }

      const pendingReset = await prisma.$transaction(async (tx) => {
        const userRequests = await tx.passwordReset.count({
          where: {
            userId: user.id,
            createdAt: { gte: windowStart },
          },
        });
        if (userRequests >= RESET_REQUEST_LIMIT) return null;

        await tx.passwordReset.updateMany({
          where: {
            userId: user.id,
            usedAt: null,
            invalidAt: null,
          },
          data: { invalidAt: now },
        });

        const code = generateResetCode();
        const expiresAt = new Date(now.getTime() + RESET_CODE_TTL_MINUTES * 60 * 1000);
        const reset = await tx.passwordReset.create({
          data: {
            userId: user.id,
            codeHash: hashResetValue(code),
            expiresAt,
            requestIp: ipHash,
          },
          select: { id: true },
        });
        return { id: reset.id, code };
      }, { isolationLevel: "Serializable", maxWait: 5_000, timeout: 10_000 });

      if (pendingReset) {
        try {
          await createEmailSender().sendPasswordReset({
            to: user.email,
            code: pendingReset.code,
            expiresMinutes: RESET_CODE_TTL_MINUTES,
          });
          const cookieStore = await cookies();
          cookieStore.set(RESET_REQUEST_COOKIE, signResetCookie(pendingReset.id, "request"), {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/",
            maxAge: RESET_CODE_TTL_MINUTES * 60,
          });
        } catch {
          await prisma.passwordReset.update({
            where: { id: pendingReset.id },
            data: { invalidAt: now },
          });
        }
      }
    }
  } catch {
    // Deliberately return the same response for database and delivery failures.
  }

  return { success: "If an account exists for that email, a reset code has been sent." };
}

export async function verifyPasswordResetCodeAction(
  _previousState: PasswordResetState,
  formData: FormData
): Promise<PasswordResetState> {
  const parsed = codeSchema.safeParse({ code: formData.get("code") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Enter a valid code." };
  }

  const cookieStore = await cookies();
  const resetId = readResetCookie(cookieStore.get(RESET_REQUEST_COOKIE)?.value, "request");
  if (!resetId) {
    return { error: "The reset request is missing or has expired." };
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const reset = await tx.passwordReset.findUnique({
        where: { id: resetId },
        select: {
          id: true,
          codeHash: true,
          expiresAt: true,
          attempts: true,
          verifiedAt: true,
          usedAt: true,
          invalidAt: true,
        },
      });

      if (
        !reset ||
        reset.verifiedAt ||
        reset.usedAt ||
        reset.invalidAt ||
        reset.expiresAt.getTime() <= Date.now() ||
        reset.attempts >= RESET_REQUEST_MAX_ATTEMPTS
      ) {
        return { status: "invalid" as const };
      }

      if (!resetCodesEqual(reset.codeHash, parsed.data.code)) {
        const attempts = reset.attempts + 1;
        await tx.passwordReset.update({
          where: { id: reset.id },
          data: {
            attempts,
            invalidAt:
              attempts >= RESET_REQUEST_MAX_ATTEMPTS ? new Date() : undefined,
          },
        });
        return {
          status:
            attempts >= RESET_REQUEST_MAX_ATTEMPTS
              ? ("attempts" as const)
              : ("incorrect" as const),
        };
      }

      await tx.passwordReset.update({
        where: { id: reset.id },
        data: { attempts: reset.attempts + 1, verifiedAt: new Date() },
      });
      return { status: "verified" as const };
    }, { isolationLevel: "Serializable", maxWait: 5_000, timeout: 10_000 });

    if (result.status === "verified") {
      cookieStore.set(RESET_VERIFIED_COOKIE, signResetCookie(resetId, "verified"), {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 15 * 60,
      });
      cookieStore.delete(RESET_REQUEST_COOKIE);
      return { success: "Code verified. You can now set a new password." };
    }

    if (result.status === "attempts") {
      return { error: "Maximum verification attempts reached." };
    }
    if (result.status === "invalid") {
      return { error: "The verification code is invalid or has expired." };
    }
    return { error: "The verification code is incorrect." };
  } catch {
    return { error: "The verification request could not be completed." };
  }
}

export async function resetPasswordAction(
  _previousState: PasswordResetState,
  formData: FormData
): Promise<PasswordResetState> {
  const parsed = resetSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid password." };
  }

  const cookieStore = await cookies();
  const resetId = readResetCookie(cookieStore.get(RESET_VERIFIED_COOKIE)?.value, "verified");
  if (!resetId) {
    return { error: "The password reset session is missing or has expired." };
  }

  try {
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      const reset = await tx.passwordReset.findUnique({
        where: { id: resetId },
        select: {
          id: true,
          userId: true,
          expiresAt: true,
          verifiedAt: true,
          usedAt: true,
          invalidAt: true,
        },
      });

      if (
        !reset ||
        !reset.verifiedAt ||
        reset.usedAt ||
        reset.invalidAt ||
        reset.expiresAt.getTime() <= now.getTime()
      ) {
        throw new Error("RESET_INVALID");
      }

      const user = await tx.user.findUnique({
        where: { id: reset.userId },
        select: { id: true, active: true, sessionVersion: true },
      });
      if (!user?.active) throw new Error("RESET_INVALID");

      const passwordHash = await hashPasswordForReset(parsed.data.password);

      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          passwordChangedAt: now,
          sessionVersion: { increment: 1 },
        },
      });

      await tx.passwordReset.updateMany({
        where: {
          userId: user.id,
          usedAt: null,
          invalidAt: null,
        },
        data: { invalidAt: now },
      });

      await tx.passwordReset.update({
        where: { id: reset.id },
        data: { usedAt: now, invalidAt: now },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: "password.reset",
          entity: "User",
          entityId: user.id,
          details: { sessionVersion: user.sessionVersion + 1 },
        },
      });
    }, { isolationLevel: "Serializable", maxWait: 5_000, timeout: 10_000 });

    cookieStore.delete(RESET_VERIFIED_COOKIE);
    cookieStore.delete(RESET_REQUEST_COOKIE);
    return { success: "Password reset successfully. You can now sign in with the new password." };
  } catch (error) {
    if (error instanceof Error && error.message === "RESET_INVALID") {
      return { error: "The password reset request is invalid or has expired." };
    }
    return { error: "The password could not be reset. Please request a new code." };
  }
}
