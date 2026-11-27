import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getEnv, getFeatures, resetEnvForTests } from "./env";
import { assertSameOrigin, HttpError } from "./http";

/** With no environment at all, every server route answers 503 instead of crashing. */

const KEYS = ["DATABASE_URL", "BETTER_AUTH_SECRET", "NEXT_PUBLIC_APP_URL", "ANTHROPIC_API_KEY", "STRIPE_SECRET_KEY"];
let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  for (const k of KEYS) delete process.env[k];
  resetEnvForTests();
});

afterEach(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  resetEnvForTests();
});

const req = (path: string, method = "POST") =>
  new Request(`http://localhost:3202${path}`, {
    method,
    headers: { "content-type": "application/json", origin: "http://localhost:3202" },
    body: method === "GET" ? undefined : "{}",
  });

describe("local-only mode (no env)", () => {
  it("reports every feature off", () => {
    expect(getFeatures()).toEqual({ accounts: false, ai: false, billing: false });
  });

  it("answers 503 accounts_disabled from every account route", async () => {
    const auth = await import("@/app/api/auth/[...all]/route");
    const sync = await import("@/app/api/sync/route");
    const account = await import("@/app/api/account/route");
    for (const res of [
      await sync.POST(req("/api/sync")),
      await auth.POST(req("/api/auth/sign-in/email")),
      await auth.GET(req("/api/auth/get-session", "GET")),
      await account.DELETE(req("/api/account", "DELETE")),
    ]) {
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ error: "accounts_disabled" });
    }
  });
});

describe("env parsing", () => {
  it("treats empty and invalid values as unset", () => {
    const env = getEnv({ DATABASE_URL: "", BETTER_AUTH_SECRET: "short", ANTHROPIC_API_KEY: "k" });
    expect(env.DATABASE_URL).toBeUndefined();
    expect(env.BETTER_AUTH_SECRET).toBeUndefined();
    expect(getFeatures(env)).toEqual({ accounts: false, ai: true, billing: false });
  });

  it("needs both the database and the secret for accounts, and all Stripe keys for billing", () => {
    const base = { DATABASE_URL: "postgres://x@y/z", BETTER_AUTH_SECRET: "0123456789abcdef0123" };
    expect(getFeatures(getEnv(base)).accounts).toBe(true);
    expect(getFeatures(getEnv({ DATABASE_URL: base.DATABASE_URL })).accounts).toBe(false);
    const stripe = {
      STRIPE_SECRET_KEY: "sk",
      STRIPE_WEBHOOK_SECRET: "wh",
      STRIPE_PRICE_PRO_MONTHLY: "m",
      STRIPE_PRICE_PRO_YEARLY: "y",
    };
    expect(getFeatures(getEnv(stripe)).billing).toBe(false);
    expect(getFeatures(getEnv({ ...stripe, STRIPE_PRICE_PRO_LIFETIME: "l" })).billing).toBe(true);
  });
});

describe("assertSameOrigin", () => {
  const make = (headers: Record<string, string>) =>
    new Request("http://localhost:3202/api/sync", { method: "POST", headers });

  it("allows the app's own origin and same-origin fetch metadata", () => {
    expect(() => assertSameOrigin(make({ origin: "http://localhost:3202" }))).not.toThrow();
    expect(() => assertSameOrigin(make({ "sec-fetch-site": "same-origin" }))).not.toThrow();
  });

  it("refuses other origins, null origins and requests with no origin information", () => {
    const cases: Record<string, string>[] = [{ origin: "https://evil.example" }, { origin: "null" }, {}, { "sec-fetch-site": "cross-site" }];
    for (const headers of cases) {
      expect(() => assertSameOrigin(make(headers))).toThrow(HttpError);
    }
  });
});
