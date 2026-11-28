import { describe, expect, it } from "vitest";
import { onboardingHref, safeNext } from "./safe-next";

describe("safeNext", () => {
  it("keeps in-app paths", () => {
    expect(safeNext("/app/train/programs/abc")).toBe("/app/train/programs/abc");
    expect(safeNext("/app?x=1")).toBe("/app?x=1");
    expect(safeNext("%2Fapp%2Fprotein")).toBe("/app/protein");
  });

  it("refuses everything else", () => {
    for (const bad of [
      null,
      "",
      "https://evil.example/app",
      "//evil.example/app",
      "/app//evil.example",
      "/\\evil.example",
      "/apples",
      "/login",
      "/app/onboarding",
      "/app/onboarding?step=plan",
      "%E0%A4%A",
    ]) {
      expect(safeNext(bad)).toBe("/app");
    }
    expect(safeNext("/login", "/x")).toBe("/x");
  });
});

describe("onboardingHref", () => {
  it("carries a safe next and drops the rest", () => {
    expect(onboardingHref("/app/train/programs/p1")).toBe(
      "/app/onboarding?next=%2Fapp%2Ftrain%2Fprograms%2Fp1",
    );
    expect(onboardingHref("/app")).toBe("/app/onboarding");
    expect(onboardingHref("https://evil.example")).toBe("/app/onboarding");
    expect(onboardingHref(null)).toBe("/app/onboarding");
  });
});
