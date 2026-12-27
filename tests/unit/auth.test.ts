import { describe, expect, it } from "vitest";
import { authServiceUnavailable, parseRecoveryHash, SERVICE_UNAVAILABLE, signInErrorMessage } from "@/lib/auth/errors";
import { passwordSchema, safeNextPath, signInSchema, totpCodeSchema } from "@/lib/auth/password";

describe("password rules", () => {
  it("accepts a strong password", () => {
    expect(passwordSchema.safeParse("CorrectHorse42").success).toBe(true);
  });
  it.each([
    ["short", "Ab1"],
    ["no upper case", "correcthorse42"],
    ["no lower case", "CORRECTHORSE42"],
    ["no number", "CorrectHorseBattery"],
  ])("rejects a password with %s", (_, pw) => {
    expect(passwordSchema.safeParse(pw).success).toBe(false);
  });
});

describe("sign-in input", () => {
  it("requires a valid email and a password", () => {
    expect(signInSchema.safeParse({ email: "me@example.com", password: "x" }).success).toBe(true);
    expect(signInSchema.safeParse({ email: "not-an-email", password: "x" }).success).toBe(false);
    expect(signInSchema.safeParse({ email: "me@example.com", password: "" }).success).toBe(false);
  });
  it("only accepts 6-digit authenticator codes", () => {
    expect(totpCodeSchema.safeParse("123456").success).toBe(true);
    expect(totpCodeSchema.safeParse("12345").success).toBe(false);
    expect(totpCodeSchema.safeParse("12345a").success).toBe(false);
  });
});

describe("post-sign-in redirect", () => {
  it("keeps in-app paths", () => {
    expect(safeNextPath("/training")).toBe("/training");
  });
  it.each(["https://evil.example", "//evil.example", "/\\evil.example", "/login", "/auth/confirm", undefined, 42])(
    "falls back to the dashboard for %s",
    (next) => {
      expect(safeNextPath(next)).toBe("/dashboard");
    },
  );
});

describe("sign-in errors", () => {
  it.each([undefined, 0, 401, 403, 404, 500, 503, 540])("says the service is unavailable for status %s", (status) => {
    expect(signInErrorMessage({ status })).toBe(SERVICE_UNAVAILABLE);
  });
  it("blames the email and password only when Supabase rejected them", () => {
    expect(signInErrorMessage({ status: 400, code: "invalid_credentials" })).toContain("don't match");
    expect(signInErrorMessage({ status: 429 })).toContain("Too many attempts");
  });
  it("doesn't call failures that only happen for real accounts an outage", () => {
    expect(authServiceUnavailable({ status: 429 })).toBe(false);
    expect(authServiceUnavailable({ status: 500 })).toBe(false);
  });
});

describe("password reset link", () => {
  it("reads the session from a recovery link", () => {
    expect(parseRecoveryHash("#access_token=a&refresh_token=r&type=recovery")).toEqual({
      accessToken: "a",
      refreshToken: "r",
    });
  });
  it("rejects expired links and other link types", () => {
    expect(parseRecoveryHash("#error=access_denied&error_code=otp_expired")).toBe("invalid");
    expect(parseRecoveryHash("#access_token=a&refresh_token=r&type=magiclink")).toBe("invalid");
  });
  it("ignores an empty hash", () => {
    expect(parseRecoveryHash("")).toBeNull();
  });
});
