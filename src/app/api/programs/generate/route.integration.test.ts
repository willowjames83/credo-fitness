import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { buildCoachContext, type PlanRequest } from "@/domain/coach";
import { ASOF, heavyUser } from "@/domain/coach/testing";
import { AiError, setAiProviderForTests } from "@/server/ai";
import { createFakeProvider, type FakeProviderOptions } from "@/server/ai/fake";
import { QUOTAS, readQuota } from "@/server/coach/usage";
import { requireDb } from "@/server/db";
import { user } from "@/server/db/schema";
import { setupTestDatabase, teardownTestDatabase } from "@/server/test/pg";

/** What a plan request costs: a slot of the daily quota unless no model call completed. */

let signedIn: { id: string } | null = null;
vi.mock("@/server/session", () => ({ requireUser: async () => signedIn }));

const reachable = await setupTestDatabase();
afterEach(() => setAiProviderForTests(undefined));
afterAll(teardownTestDatabase);

const ORIGIN = "http://localhost:3202";
const context = buildCoachContext(heavyUser(), ASOF);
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
const UNUSABLE = { name: "x", days: [{ label: "x", exercises: [{ exerciseId: "made_up" }] }] };

/** One request by a new user against a provider that answers with `json`. */
async function generate(json?: FakeProviderOptions["json"], signal?: AbortSignal) {
  const id = randomUUID();
  await requireDb().insert(user).values({ id, name: "t", email: `${id}@test.local`, updatedAt: new Date() });
  signedIn = { id };
  setAiProviderForTests(createFakeProvider({ chunkDelayMs: 0, json }));
  const { POST } = await import("./route");
  const res = await POST(
    new Request(`${ORIGIN}/api/programs/generate`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ request: PLAN, context }),
      signal,
    }),
  );
  const body = res.status === 200 ? ((await res.json()) as { origin: string; quota: { used: number; remaining: number } }) : null;
  return { res, body, used: (await readQuota(id, "plan")).used };
}

const fail = (code: ConstructorParameters<typeof AiError>[0]) => () => {
  throw new AiError(code);
};

describe.skipIf(!reachable)("POST /api/programs/generate: the daily quota", () => {
  it("counts a plan the model wrote", async () => {
    const { body, used } = await generate();
    expect(body).toMatchObject({ origin: "ai", quota: { used: 1, remaining: QUOTAS.plan.max - 1 } });
    expect(used).toBe(1);
  });

  it("counts a fallback when the model answered but its plans broke the rules", async () => {
    const { res, body, used } = await generate(() => UNUSABLE);
    expect(body).toMatchObject({ origin: "fallback", quota: { used: 1, remaining: QUOTAS.plan.max - 1 } });
    expect(res.headers.get("X-Credo-Quota-Remaining")).toBe(String(QUOTAS.plan.max - 1));
    expect(used).toBe(1);
  });

  it("counts a fallback when the first call completed and the repair could not reach the provider", async () => {
    const { body, used } = await generate((_request, call) => (call === 0 ? UNUSABLE : fail("overloaded")()));
    expect(body!.origin).toBe("fallback");
    expect(used).toBe(1);
  });

  it.each(["refused", "truncated", "invalid_output"] as const)("counts a call that ran to the end but was %s", async (code) => {
    const { body, used } = await generate(fail(code));
    expect(body!.origin).toBe("fallback");
    expect(used).toBe(1);
  });

  it.each(["unavailable", "overloaded", "rate_limited", "timeout"] as const)("gives the slot back when no call completed: %s", async (code) => {
    const { res, body, used } = await generate(fail(code));
    expect(body).toMatchObject({ origin: "fallback", quota: { used: 0, remaining: QUOTAS.plan.max } });
    expect(res.headers.get("X-Credo-Quota-Remaining")).toBe(String(QUOTAS.plan.max));
    expect(used).toBe(0);
  });

  it("still never refunds a client abort", async () => {
    const { res, used } = await generate(fail("aborted"));
    expect(res.status).toBe(499);
    expect(used).toBe(1);
  });
});
