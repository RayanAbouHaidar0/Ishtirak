import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { hash } from "bcryptjs";

export const RESET_CODE_TTL_MINUTES = 10;
export const RESET_REQUEST_MAX_ATTEMPTS = 5;
export const RESET_REQUEST_LIMIT = 3;
export const RESET_IP_LIMIT = 10;
export const RESET_REQUEST_COOKIE = "ishtirak_reset_request";
export const RESET_VERIFIED_COOKIE = "ishtirak_reset_verified";
export const RESET_REQUEST_COOKIE_MAX_AGE_MS = RESET_CODE_TTL_MINUTES * 60 * 1000;
export const RESET_VERIFIED_COOKIE_MAX_AGE_MS = 15 * 60 * 1000;
export const RESET_COOKIE_CLOCK_SKEW_MS = 30 * 1000;

export async function hashPasswordForReset(password: string) {
  return hash(password, 12);
}

export function generateResetCode() {
  return String(randomInt(100_000, 1_000_000));
}

export function hashResetValue(value: string) {
  const secret =
    process.env.PASSWORD_RESET_CODE_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim();
  if (!secret) throw new Error("Password reset code secret is not configured.");
  return createHmac("sha256", secret).update(value).digest("hex");
}

export function resetCodesEqual(storedHash: string, code: string) {
  const providedHash = Buffer.from(hashResetValue(code), "hex");
  const actualHash = Buffer.from(storedHash, "hex");
  return (
    providedHash.length === actualHash.length &&
    timingSafeEqual(providedHash, actualHash)
  );
}

export function hashResetIp(ip: string) {
  return hashResetValue(`ip:${ip.trim().toLowerCase() || "unknown"}`);
}

export function signResetCookie(resetId: string, stage: "request" | "verified") {
  const payload = Buffer.from(
    JSON.stringify({ resetId, stage, issuedAt: Date.now() }),
    "utf8"
  ).toString("base64url");
  const secret =
    process.env.PASSWORD_RESET_CODE_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim();
  if (!secret) throw new Error("Password reset code secret is not configured.");
  const signature = createHmac("sha256", secret)
    .update(`${stage}:${payload}`)
    .digest("base64url");
  return `${payload}.${signature}`;
}

export function getTrustedResetIp(headers: Headers) {
  const configured = process.env.PASSWORD_RESET_TRUSTED_PROXY_IPS?.trim();
  if (!configured) return null;

  const trustedProxyIps = new Set(
    configured
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean)
  );
  if (trustedProxyIps.size === 0) return null;

  const forwardedFor = headers.get("x-forwarded-for")?.split(",").map((value) => value.trim());
  const clientIp = forwardedFor?.[0];
  if (!clientIp || !trustedProxyIps.has(forwardedFor.at(-1) ?? "")) return null;

  return clientIp;
}

export function readResetCookie(
  cookie: string | undefined,
  stage: "request" | "verified",
  now = Date.now()
) {
  if (!cookie) return null;
  const separator = cookie.lastIndexOf(".");
  if (separator < 1) return null;

  const payload = cookie.slice(0, separator);
  const signature = cookie.slice(separator + 1);
  const secret =
    process.env.PASSWORD_RESET_CODE_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim();
  if (!secret) return null;

  const expected = createHmac("sha256", secret)
    .update(`${stage}:${payload}`)
    .digest("base64url");
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (
    actualBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(actualBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      resetId?: string;
      stage?: string;
      issuedAt?: number;
    };
    if (
      parsed.resetId &&
      parsed.stage === stage &&
      typeof parsed.issuedAt === "number" &&
      parsed.issuedAt <= now + RESET_COOKIE_CLOCK_SKEW_MS
    ) {
      const maxAge =
        stage === "request"
          ? RESET_REQUEST_COOKIE_MAX_AGE_MS
          : RESET_VERIFIED_COOKIE_MAX_AGE_MS;
      if (now - parsed.issuedAt <= maxAge) return parsed.resetId;
    }
  } catch {
    return null;
  }
  return null;
}
