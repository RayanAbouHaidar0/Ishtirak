import { beforeAll, describe, expect, it } from "vitest";
import {
  generateResetCode,
  getTrustedResetIp,
  hashResetValue,
  readResetCookie,
  resetCodesEqual,
  signResetCookie,
} from "./password-reset";

beforeAll(() => {
  process.env.PASSWORD_RESET_CODE_SECRET = "test-reset-secret";
});

describe("password reset cryptography", () => {
  it("generates six-digit codes", () => {
    for (let index = 0; index < 100; index += 1) {
      expect(generateResetCode()).toMatch(/^\d{6}$/);
    }
  });

  it("HMACs codes with no plaintext reconstruction", () => {
    const hash = hashResetValue("123456");
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain("123456");
  });

  it("uses timing-safe code comparison", () => {
    const hash = hashResetValue("123456");
    expect(resetCodesEqual(hash, "123456")).toBe(true);
    expect(resetCodesEqual(hash, "654321")).toBe(false);
  });

  it("signs and validates reset request cookies", () => {
    const requestCookie = signResetCookie("reset-1", "request");
    expect(readResetCookie(requestCookie, "request")).toBe("reset-1");
    expect(readResetCookie(requestCookie, "verified")).toBeNull();
  });

  it("ignores forwarded IP headers when no trusted proxy is configured", () => {
    delete process.env.PASSWORD_RESET_TRUSTED_PROXY_IPS;
    expect(getTrustedResetIp(new Headers({ "x-forwarded-for": "203.0.113.20" }))).toBeNull();
  });

  it("uses a forwarded IP only from the configured trusted proxy allowlist", () => {
    process.env.PASSWORD_RESET_TRUSTED_PROXY_IPS = "10.0.0.5";
    expect(
      getTrustedResetIp(new Headers({ "x-forwarded-for": "203.0.113.20, 10.0.0.5" }))
    ).toBe("203.0.113.20");
    expect(
      getTrustedResetIp(new Headers({ "x-forwarded-for": "203.0.113.20, 10.0.0.99" }))
    ).toBeNull();
  });

  it("rejects stale and future-dated cookies", () => {
    const now = Date.now();
    const cookie = signResetCookie("reset-1", "verified");

    expect(readResetCookie(cookie, "verified", now)).not.toBeNull();
    expect(readResetCookie(cookie, "verified", now + 16 * 60 * 1000)).toBeNull();
    expect(readResetCookie(cookie, "verified", now - 60 * 1000)).toBeNull();
  });

  it("rejects a tampered cookie", () => {
    const cookie = signResetCookie("reset-1", "verified");
    expect(readResetCookie(`${cookie.slice(0, -1)}x`, "verified")).toBeNull();
  });
});
