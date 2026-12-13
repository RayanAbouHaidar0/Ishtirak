import { createHmac } from "node:crypto";
import { prisma } from "@/app/lib/prisma";

const MAX_FAILURES = 5;
const WINDOW_MINUTES = 15;
const RETENTION_HOURS = 24;
let lastCleanupAt = 0;

function getKey(email: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is required for login throttling.");
  return createHmac("sha256", secret).update(email).digest("hex");
}

async function cleanupExpiredAttempts() {
  const now = Date.now();
  if (now - lastCleanupAt < 60 * 60 * 1000) return;

  lastCleanupAt = now;
  await prisma.loginAttempt.deleteMany({
    where: {
      updatedAt: {
        lt: new Date(now - RETENTION_HOURS * 60 * 60 * 1000),
      },
    },
  });
}

export async function isLoginLocked(email: string) {
  await cleanupExpiredAttempts();
  const attempt = await prisma.loginAttempt.findUnique({
    where: { keyHash: getKey(email) },
    select: { attempts: true, windowStartedAt: true },
  });

  return Boolean(
    attempt &&
      attempt.attempts >= MAX_FAILURES &&
      Date.now() - attempt.windowStartedAt.getTime() < WINDOW_MINUTES * 60 * 1000
  );
}

export async function recordLoginFailure(email: string) {
  const key = getKey(email);

  await prisma.$executeRaw`
    INSERT INTO login_attempts (key_hash, attempts, window_started_at, updated_at)
    VALUES (${key}, 1, UTC_TIMESTAMP(), UTC_TIMESTAMP())
    ON DUPLICATE KEY UPDATE
      attempts = IF(window_started_at < UTC_TIMESTAMP() - INTERVAL 15 MINUTE, 1, attempts + 1),
      window_started_at = IF(window_started_at < UTC_TIMESTAMP() - INTERVAL 15 MINUTE, UTC_TIMESTAMP(), window_started_at),
      updated_at = UTC_TIMESTAMP()
  `;
}

export async function clearLoginFailures(email: string) {
  await prisma.loginAttempt.deleteMany({
    where: { keyHash: getKey(email) },
  });
}