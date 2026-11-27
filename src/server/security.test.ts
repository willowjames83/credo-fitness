import { afterEach, describe, expect, it, vi } from "vitest";
import { aiMode, getAiProvider } from "./ai";
import { billingMode, fakeAllowed, setBillingModeOverride } from "./billing/config";
import { resetEnvForTests } from "./env";
import { clientIp } from "./ip";
import { PERMISSIONS_POLICY, contentSecurityPolicy, securityHeaderRules } from "./security-headers";

// Route handlers that call `connection()` need a Next request scope; these tests call them directly.
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection: async () => {} }));

const env = process.env as Record<string, string | undefined>;
const saved = { ...env };
afterEach(() => {
  for (const key of Object.keys(env)) if (!(key in saved)) delete env[key];
  Object.assign(env, saved);
  setBillingModeOverride(null);
  resetEnvForTests();
});

/** Production with the fakes requested: they must stay off. */
function production() {
  env.NODE_ENV = "production";
  env.CREDO_AI_FAKE = "1";
  env.CREDO_BILLING_FAKE = "1";
  env.DATABASE_URL = "postgres://nobody:nothing@127.0.0.1:1/none";
  env.BETTER_AUTH_SECRET = "x".repeat(40);
  delete env.ANTHROPIC_API_KEY;
  resetEnvForTests();
}

describe("the fakes can never run in production", () => {
  it("AI: CREDO_AI_FAKE is ignored when NODE_ENV=production", async () => {
    expect(aiMode({ CREDO_AI_FAKE: "1", NODE_ENV: "development" })).toBe("fake");
    expect(aiMode({ CREDO_AI_FAKE: "1", NODE_ENV: "test" })).toBe("fake");
    production();
    expect(aiMode()).toBeNull();
    expect(getAiProvider()).toBeNull();
    const features = await import("@/app/api/features/route");
    expect(await (await features.GET()).json()).toMatchObject({ ai: false });
  });

  it("billing: CREDO_BILLING_FAKE is ignored, and the override cannot switch the fake on", () => {
    production();
    expect(fakeAllowed()).toBe(false);
    expect(billingMode()).toBe("off");
    setBillingModeOverride("fake");
    expect(billingMode()).toBe("off");
  });

  it("billing: every fake route answers 404 (before touching the database)", async () => {
    production();
    const control = await import("@/app/api/billing/fake/control/route");
    const checkout = await import("@/app/api/billing/fake/checkout/route");
    const portal = await import("@/app/api/billing/fake/portal/route");
    const json = (path: string, body: unknown) =>
      new Request(`http://localhost${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost" },
        body: JSON.stringify(body),
      });
    const form = (path: string) =>
      new Request(`http://localhost${path}`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", origin: "http://localhost" },
        body: "session=x&action=pay",
      });
    expect((await control.POST(json("/api/billing/fake/control", { action: "mode", mode: null }))).status).toBe(404);
    expect((await control.POST(json("/api/billing/fake/control", { action: "renew" }))).status).toBe(404);
    expect((await checkout.POST(form("/api/billing/fake/checkout"))).status).toBe(404);
    expect((await checkout.GET(new Request("http://localhost/api/billing/fake/checkout?session=x"))).status).toBe(404);
    expect((await portal.POST(form("/api/billing/fake/portal"))).status).toBe(404);
    expect((await portal.GET(new Request("http://localhost/api/billing/fake/portal?session=x"))).status).toBe(404);
  });

  it("billing: the webhook refuses when billing is off (no fake signatures accepted)", async () => {
    production();
    const webhook = await import("@/app/api/billing/webhook/route");
    const res = await webhook.POST(
      new Request("http://localhost/api/billing/webhook", { method: "POST", headers: { "stripe-signature": "t=1,v1=x" }, body: "{}" }),
    );
    expect(res.status).toBe(503);
  });
});

describe("client IP for rate limits", () => {
  const h = (init: Record<string, string>) => new Headers(init);

  it("uses a single-address X-Forwarded-For (what Vercel and edge platforms send)", () => {
    expect(clientIp(h({ "x-forwarded-for": "203.0.113.7" }), {})).toBe("203.0.113.7");
  });

  it("never trusts the client-controlled leftmost entry of a chain", () => {
    // A client sends a forged XFF; the proxy appends the real address.
    const ip = clientIp(h({ "x-forwarded-for": "6.6.6.6, 203.0.113.7" }), {});
    expect(ip).not.toBe("6.6.6.6");
  });

  it("walks the chain from the right, skipping trusted proxies", () => {
    const ip = clientIp(h({ "x-forwarded-for": "6.6.6.6, 203.0.113.7, 10.0.0.2" }), { CREDO_TRUSTED_PROXIES: "10.0.0.0/8" });
    expect(ip).toBe("203.0.113.7");
  });

  it("reads the configured platform header instead", () => {
    const headers = h({ "x-forwarded-for": "6.6.6.6", "cf-connecting-ip": "198.51.100.4" });
    expect(clientIp(headers, { CREDO_CLIENT_IP_HEADERS: "cf-connecting-ip" })).toBe("198.51.100.4");
  });
});

describe("security headers", () => {
  it("ships a CSP that forbids framing, plugins, base hijacking and third-party connections", () => {
    const csp = contentSecurityPolicy({ dev: false, https: true });
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/https?:\/\//);
    expect(contentSecurityPolicy({ dev: true, https: false })).toContain("'unsafe-eval'");
    expect(contentSecurityPolicy({ dev: false, https: false })).not.toContain("upgrade-insecure-requests");
  });

  it("sends anti-framing, nosniff, referrer, permissions and HSTS headers on every path", () => {
    const [all, oauth] = securityHeaderRules({ dev: false, https: true });
    expect(all!.source).toBe("/:path*");
    const byKey = Object.fromEntries(all!.headers.map((x) => [x.key, x.value]));
    expect(byKey).toMatchObject({
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Cross-Origin-Opener-Policy": "same-origin",
    });
    expect(byKey["Strict-Transport-Security"]).toMatch(/max-age=\d{8}/);
    expect(oauth).toMatchObject({ source: "/oauth/:path*" });
    expect(PERMISSIONS_POLICY).toContain("camera=()");
    expect(PERMISSIONS_POLICY).toContain("microphone=()");
    expect(PERMISSIONS_POLICY).toContain("geolocation=()");
    expect(PERMISSIONS_POLICY).toContain("screen-wake-lock=(self)");
    // No HSTS from the dev server.
    const dev = securityHeaderRules({ dev: true, https: false })[0]!.headers.map((x) => x.key);
    expect(dev).not.toContain("Strict-Transport-Security");
  });
});
