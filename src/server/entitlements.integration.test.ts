import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { buildCoachContext, workoutShareSnapshot, type PlanRequest } from "@/domain/coach";
import { ASOF, heavyUser } from "@/domain/coach/testing";
import { requireDb } from "./db";
import { user } from "./db/schema";
import { setBillingModeOverride } from "./billing/config";
import { setBillingProviderForTests } from "./billing/registry";
import { ensureAccount, updateAccount } from "./billing/store";
import { createToken } from "./mcp/tokens";
import { pkceChallenge } from "./mcp/oauth";
import { appFetch, rpc } from "./mcp/test/harness";
import { setupTestDatabase, teardownTestDatabase } from "./test/pg";

/**
 * Server-side entitlement enforcement, through the real route handlers: every Pro surface
 * answers 402 for a Free user after the trial, works in the trial and on Pro, and works for
 * everyone when billing is off.
 */

// `connection()` needs a Next request scope; route handlers are called directly here.
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection: async () => {} }));

process.env.CREDO_BILLING_FAKE = "1";
process.env.CREDO_AI_FAKE = "1";
const reachable = await setupTestDatabase();
afterAll(async () => {
  setBillingModeOverride(null);
  setBillingProviderForTests(null);
  await teardownTestDatabase();
});
afterEach(() => setBillingModeOverride(null));

const ORIGIN = "http://localhost:3202";
const DAY = 86_400_000;
type Plan = "free" | "trial" | "pro";

interface TestUser {
  id: string;
  cookie: string;
}

async function signUp(): Promise<TestUser> {
  const auth = await import("@/app/api/auth/[...all]/route");
  const email = `ent.${randomUUID().slice(0, 12)}@example.com`;
  const res = await auth.POST(
    new Request(`${ORIGIN}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ email, password: "correct horse battery", name: "" }),
    }),
  );
  expect(res.status).toBe(200);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const [row] = await requireDb().select().from(user).where(eq(user.email, email));
  return { id: row!.id, cookie };
}

/** Put the user on a plan: a fresh trial, Free (trial long over), or Pro (lifetime). */
async function setPlan(u: TestUser, plan: Plan) {
  const now = Date.now();
  await ensureAccount(u.id, now);
  if (plan === "trial") await updateAccount(u.id, { trialStartedAt: now, lifetime: false });
  if (plan === "free") await updateAccount(u.id, { trialStartedAt: now - 60 * DAY, lifetime: false });
  if (plan === "pro") await updateAccount(u.id, { trialStartedAt: now - 60 * DAY, lifetime: true });
}

function req(path: string, u: TestUser | null, init: { method?: string; body?: unknown; origin?: string } = {}) {
  return new Request(`${ORIGIN}${path}`, {
    method: init.method ?? "POST",
    headers: {
      "content-type": "application/json",
      origin: init.origin ?? ORIGIN,
      ...(u ? { cookie: u.cookie } : {}),
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
}

const data = heavyUser();
const context = buildCoachContext(data, ASOF);
const PLAN: PlanRequest = {
  daysPerWeek: 3,
  sessionMinutes: 60,
  focus: "longevity",
  equipment: ["barbell", "dumbbell", "bench", "rack", "pull_up_bar", "kettlebell"],
  notes: "",
  experience: "intermediate",
  favorites: [],
  avoided: [],
};
const coachBody = { messages: [{ role: "user", content: "How is my squat going?" }], context };

async function coachPost(u: TestUser) {
  const route = await import("@/app/api/coach/route");
  return route.POST(req("/api/coach", u, { body: coachBody }));
}
async function planPost(u: TestUser) {
  const route = await import("@/app/api/programs/generate/route");
  return route.POST(req("/api/programs/generate", u, { body: { request: PLAN, context } }));
}
async function sharePost(u: TestUser) {
  const route = await import("@/app/api/share/route");
  return route.POST(req("/api/share", u, { body: { snapshot: workoutShareSnapshot(data.workouts.at(-1)!, data) } }));
}

async function expect402(res: Response, feature: string) {
  expect(res.status).toBe(402);
  const body = (await res.json()) as Record<string, unknown>;
  expect(body).toMatchObject({ error: "payment_required", feature, upgradeUrl: "/app/you/plan" });
  expect(typeof body.message).toBe("string");
}

describe.skipIf(!reachable)("entitlements: coach, AI plans, share links", () => {
  let u: TestUser;
  beforeAll(async () => {
    u = await signUp();
  });

  it("Free after the trial: 402 for the coach, AI plans and creating share links", async () => {
    await setPlan(u, "free");
    await expect402(await coachPost(u), "coach");
    await expect402(await planPost(u), "ai_plans");
    await expect402(await sharePost(u), "share_links");

    const coach = await import("@/app/api/coach/route");
    const status = (await (await coach.GET(req("/api/coach", u, { method: "GET" }))).json()) as Record<string, unknown>;
    expect(status).toMatchObject({
      available: true,
      signedIn: true,
      entitlement: { plan: "free", billingEnabled: true, coach: false, aiPlans: false, upgradeUrl: "/app/you/plan" },
    });
  });

  it("in the trial: allowed", async () => {
    await setPlan(u, "trial");
    const res = await coachPost(u);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("ndjson");
    await res.text();
    expect((await planPost(u)).status).toBe(200);
    expect((await sharePost(u)).status).toBe(201);
    const coach = await import("@/app/api/coach/route");
    const status = (await (await coach.GET(req("/api/coach", u, { method: "GET" }))).json()) as Record<string, unknown>;
    expect(status).toMatchObject({ entitlement: { plan: "trial", coach: true, aiPlans: true } });
  });

  it("on Pro: allowed", async () => {
    await setPlan(u, "pro");
    const res = await coachPost(u);
    expect(res.status).toBe(200);
    await res.text();
    expect((await planPost(u)).status).toBe(200);
    expect((await sharePost(u)).status).toBe(201);
  });

  it("billing off: everything allowed for a Free user", async () => {
    await setPlan(u, "free");
    setBillingModeOverride("off");
    const res = await coachPost(u);
    expect(res.status).toBe(200);
    await res.text();
    expect((await planPost(u)).status).toBe(200);
    expect((await sharePost(u)).status).toBe(201);
    const coach = await import("@/app/api/coach/route");
    const status = (await (await coach.GET(req("/api/coach", u, { method: "GET" }))).json()) as Record<string, unknown>;
    expect(status).toMatchObject({ entitlement: { billingEnabled: false, coach: true, aiPlans: true } });
  });

  it("reading a public link and revoking your own stay open on Free", async () => {
    await setPlan(u, "pro");
    const created = (await (await sharePost(u)).json()) as { code: string };
    await setPlan(u, "free");
    const one = await import("@/app/api/share/[code]/route");
    const params = { params: Promise.resolve({ code: created.code }) };
    expect((await one.GET(req(`/api/share/${created.code}`, null, { method: "GET" }), params)).status).toBe(200);
    const list = await import("@/app/api/share/route");
    expect((await list.GET(req("/api/share", u, { method: "GET" }))).status).toBe(200);
    expect((await one.DELETE(req(`/api/share/${created.code}`, u, { method: "DELETE" }), params)).status).toBe(204);
  });

  it("the 402 comes after authentication: signed out is still 401", async () => {
    const route = await import("@/app/api/coach/route");
    expect((await route.POST(req("/api/coach", null, { body: coachBody }))).status).toBe(401);
  });
});

describe.skipIf(!reachable)("entitlements: MCP", () => {
  let u: TestUser;
  let token: string;
  beforeAll(async () => {
    u = await signUp();
    token = (await createToken(u.id, { name: "t", scope: "read_write", expiresAt: null })).token;
  });

  async function callTool(name: string, args: Record<string, unknown> = {}) {
    const res = await rpc(token, "tools/call", { name, arguments: args });
    expect(res.status).toBe(200);
    return (res.body as { result: { isError?: boolean; content: { text: string }[] } }).result;
  }

  it("Free: the client connects and lists tools, every tool call answers with the upgrade message", async () => {
    await setPlan(u, "free");
    const list = await rpc(token, "tools/list");
    expect(list.status).toBe(200);
    expect((list.body as { result: { tools: unknown[] } }).result.tools.length).toBeGreaterThan(10);
    for (const name of ["get_profile", "log_protein"]) {
      const result = await callTool(name, name === "log_protein" ? { grams: 30 } : {});
      expect(result.isError).toBe(true);
      expect(result.content[0]!.text).toMatch(/Credo Pro/);
      expect(result.content[0]!.text).toContain(`${ORIGIN}/app/you/plan`);
    }
  });

  it("trial, Pro and billing off: tool calls work", async () => {
    for (const setup of [() => setPlan(u, "trial"), () => setPlan(u, "pro"), async () => (await setPlan(u, "free"), setBillingModeOverride("off"))]) {
      await setup();
      const result = await callTool("get_profile");
      expect(result.isError).toBeFalsy();
      setBillingModeOverride(null);
    }
  });

  it("personal access tokens: creating one needs Pro; listing and revoking do not", async () => {
    const route = await import("@/app/api/mcp/tokens/route");
    await setPlan(u, "free");
    await expect402(await route.POST(req("/api/mcp/tokens", u, { body: { name: "x", scope: "read" } })), "mcp");
    const listed = (await (await route.GET(req("/api/mcp/tokens", u, { method: "GET" }))).json()) as Record<string, unknown>;
    expect(listed.mcpAllowed).toBe(false);
    await setPlan(u, "pro");
    expect((await route.POST(req("/api/mcp/tokens", u, { body: { name: "x", scope: "read" } }))).status).toBe(201);
  });

  it("OAuth: consent and every token issuance need Pro; a refresh works again after upgrading", async () => {
    const register = await appFetch(`${ORIGIN}/api/mcp/oauth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ redirect_uris: ["http://localhost:45000/cb"], client_name: "Ent test" }),
    });
    const client = (await register.json()) as { client_id: string };
    const verifier = "z".repeat(64);
    const request = {
      response_type: "code",
      client_id: client.client_id,
      redirect_uri: "http://localhost:45000/cb",
      code_challenge: pkceChallenge(verifier),
      code_challenge_method: "S256",
      state: "st",
      scope: "read",
    };
    const authorize = (action: string) =>
      appFetch(`${ORIGIN}/api/mcp/oauth/authorize`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: u.cookie },
        body: JSON.stringify({ action, request }),
      });
    const exchange = (params: Record<string, string>) =>
      appFetch(`${ORIGIN}/api/mcp/oauth/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: client.client_id, ...params }),
      });

    // Free: the consent screen knows, and approving answers 402 with the upgrade message.
    await setPlan(u, "free");
    const inspected = (await (await authorize("inspect")).json()) as { entitlement: { allowed: boolean; message: string } };
    expect(inspected.entitlement.allowed).toBe(false);
    expect(inspected.entitlement.message).toMatch(/Credo Pro/);
    const refused = await authorize("approve");
    expect(refused.status).toBe(402);
    expect(((await refused.json()) as { message: string }).message).toMatch(/Credo Pro/);

    // Pro: approve, then downgrade before the code is exchanged → invalid_grant, no tokens.
    await setPlan(u, "pro");
    let approved = (await (await authorize("approve")).json()) as { redirectTo: string };
    let code = new URL(approved.redirectTo).searchParams.get("code")!;
    await setPlan(u, "free");
    let res = await exchange({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: request.redirect_uri });
    expect(res.status).toBe(400);
    const denied = (await res.json()) as { error: string; error_description: string; access_token?: string };
    expect(denied.error).toBe("invalid_grant");
    expect(denied.error_description).toMatch(/Credo Pro/);
    expect(denied.access_token).toBeUndefined();

    // Pro again: a fresh code works.
    await setPlan(u, "pro");
    approved = (await (await authorize("approve")).json()) as { redirectTo: string };
    code = new URL(approved.redirectTo).searchParams.get("code")!;
    res = await exchange({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: request.redirect_uri });
    expect(res.status).toBe(200);
    const tokens = (await res.json()) as { refresh_token: string };

    // Free: the refresh is refused but not consumed…
    await setPlan(u, "free");
    res = await exchange({ grant_type: "refresh_token", refresh_token: tokens.refresh_token });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error_description: string }).error_description).toMatch(/Credo Pro/);
    // …so after upgrading the same refresh token works (no reconnect needed).
    await setPlan(u, "pro");
    res = await exchange({ grant_type: "refresh_token", refresh_token: tokens.refresh_token });
    expect(res.status).toBe(200);

    // Billing off: a Free user can approve.
    await setPlan(u, "free");
    setBillingModeOverride("off");
    expect((await authorize("approve")).status).toBe(200);
  });
});
