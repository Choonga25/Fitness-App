import { describe, expect, it } from "vitest";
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
