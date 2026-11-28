import { describe, expect, it } from "vitest";
import { siteOrigin, vercelOrigin } from "./site-origin";
import { getEnv } from "./env";

describe("vercelOrigin", () => {
  it("is undefined off Vercel", () => {
    expect(vercelOrigin({})).toBeUndefined();
    expect(vercelOrigin({ VERCEL_URL: "x.vercel.app" })).toBeUndefined();
  });

  it("uses the production domain in production", () => {
    expect(
      vercelOrigin({
        VERCEL: "1",
        VERCEL_ENV: "production",
        VERCEL_PROJECT_PRODUCTION_URL: "credo.example",
        VERCEL_URL: "credo-abc123.vercel.app",
      }),
    ).toBe("https://credo.example");
  });

  it("falls back to the deployment address when production has no domain yet", () => {
    expect(vercelOrigin({ VERCEL: "1", VERCEL_ENV: "production", VERCEL_URL: "credo-abc123.vercel.app" })).toBe(
      "https://credo-abc123.vercel.app",
    );
  });

  it("uses the branch address on a preview, never the production domain", () => {
    expect(
      vercelOrigin({
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_PROJECT_PRODUCTION_URL: "credo.example",
        VERCEL_BRANCH_URL: "credo-git-fix.vercel.app",
        VERCEL_URL: "credo-abc123.vercel.app",
      }),
    ).toBe("https://credo-git-fix.vercel.app");
  });

  it("ignores a value that is not a bare host", () => {
    expect(vercelOrigin({ VERCEL: "1", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "bad host!" })).toBeUndefined();
    expect(vercelOrigin({ VERCEL: "1", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "https://credo.example/x" })).toBe(
      "https://credo.example",
    );
  });
});

describe("siteOrigin", () => {
  const vercel = { VERCEL: "1", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "credo.example" };

  it("prefers the configured address", () => {
    expect(siteOrigin({ ...vercel, NEXT_PUBLIC_APP_URL: "https://credo.fit" })).toBe("https://credo.fit");
  });

  it("treats an empty configured address as unset", () => {
    expect(siteOrigin({ ...vercel, NEXT_PUBLIC_APP_URL: " " })).toBe("https://credo.example");
    expect(siteOrigin({})).toBeUndefined();
  });
});

describe("getEnv on Vercel", () => {
  it("fills the app URL from the host when none is configured", () => {
    expect(getEnv({ VERCEL: "1", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "credo.example" }).NEXT_PUBLIC_APP_URL).toBe(
      "https://credo.example",
    );
  });

  it("keeps the configured app URL", () => {
    expect(
      getEnv({ VERCEL: "1", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "credo.example", NEXT_PUBLIC_APP_URL: "https://credo.fit" })
        .NEXT_PUBLIC_APP_URL,
    ).toBe("https://credo.fit");
  });

  it("stays unset off Vercel", () => {
    expect(getEnv({}).NEXT_PUBLIC_APP_URL).toBeUndefined();
  });
});
