import { getExercise } from "@/domain";
import { describe, expect, it } from "vitest";
import { buildCoachContext, planCatalogue, programShareSnapshot, workoutShareSnapshot, type PlanRequest } from "@/domain/coach";
import { ASOF, heavyUser } from "@/domain/coach/testing";
import { programSchema } from "@/data/schemas";
import { AiError } from "../ai/provider";
import { createFakeProvider, defaultFakePlan, parseCatalogue } from "../ai/fake";
import { shareSnapshotSchema } from "../share/schema";
import { isLikelyBot } from "../share/store";
import { streamCoachReply } from "./http";
import { FALLBACK_NOTICE, FALLBACK_NOTICE_BUSY, generatePlan } from "./plan";
import { COACH_SYSTEM_PROMPT, buildCoachMessages, buildCoachSystem, buildPlanUserMessage } from "./prompt";
import { coachContextSchema, coachRequestSchema } from "./schema";

const context = buildCoachContext(heavyUser(), ASOF);

describe("coach prompt assembly", () => {
  it("puts the stable prompt first and cacheable, then the context", () => {
    const system = buildCoachSystem(context);
    expect(system).toHaveLength(2);
    expect(system[0]).toEqual({ text: COACH_SYSTEM_PROMPT, cache: true });
    expect(system[1]!.text).toContain("# The athlete's Credo data");
    // Nothing volatile in the stable prompt.
    expect(COACH_SYSTEM_PROMPT).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("carries the coaching rules", () => {
    for (const phrase of ["marginal decade", "McGill Big 3", "carry", "Zone 2", "VO₂ max", "75 minutes", "not a doctor", "never ask them to log meals", "favourite"]) {
      expect(COACH_SYSTEM_PROMPT).toContain(phrase);
    }
  });

  it("explains a missing profile", () => {
    expect(buildCoachSystem(null)[1]!.text).toContain("has not set up a profile");
  });

  it("sends only recent, alternating turns starting with the user", () => {
    const msgs = [
      { role: "assistant" as const, content: "hi" },
      { role: "user" as const, content: "a" },
      { role: "user" as const, content: "b" },
      { role: "assistant" as const, content: "" },
      { role: "assistant" as const, content: "c" },
      { role: "user" as const, content: "d" },
    ];
    expect(buildCoachMessages(msgs)).toEqual([
      { role: "user", content: "a\n\nb" },
      { role: "assistant", content: "c" },
      { role: "user", content: "d" },
    ]);
    const many = Array.from({ length: 30 }, (_, i) => ({ role: (i % 2 ? "assistant" : "user") as "user" | "assistant", content: String(i) }));
    const tail = buildCoachMessages(many, 6);
    expect(tail[0]!.role).toBe("user");
    expect(tail.length).toBeLessThanOrEqual(6);
  });
});

describe("coach request schema", () => {
  it("accepts a real context", () => {
    expect(coachContextSchema.safeParse(context).success).toBe(true);
    expect(coachRequestSchema.safeParse({ messages: [{ role: "user", content: "hi" }], context }).success).toBe(true);
  });

  it("accepts rep records in the context", () => {
    const rep = { exercise: "Hammer Curl", e1rmKg: 18, previousE1rmKg: null, massKg: 14, reps: 12, at: ASOF, kind: "reps" as const, previousReps: 10 };
    expect(coachContextSchema.safeParse({ ...context, prs: [rep] }).success).toBe(true);
  });

  it("accepts the training section, and the coach is told how to read it", () => {
    const withTraining = buildCoachContext(heavyUser(), ASOF, { training: true });
    expect(withTraining.training).toBeTruthy();
    const parsed = coachContextSchema.safeParse(withTraining);
    expect(parsed.success).toBe(true);
    expect(buildCoachSystem(withTraining)[1]!.text).toContain("Training volume this week");
    expect(COACH_SYSTEM_PROMPT).toContain("Training volume this week");
    expect(COACH_SYSTEM_PROMPT).toContain("1–2 reps in reserve");
    const bad = structuredClone(withTraining) as unknown as { training: { muscles: Array<{ muscle: string }> } };
    bad.training.muscles[0]!.muscle = "neck";
    expect(coachContextSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects oversized or malformed input", () => {
    const bad = structuredClone(context) as unknown as { workouts: unknown[] };
    bad.workouts = Array.from({ length: 40 }, () => context.workouts[0]);
    expect(coachContextSchema.safeParse(bad).success).toBe(false);
    expect(coachContextSchema.safeParse({ ...context, extra: 1 }).success).toBe(false);
    expect(coachRequestSchema.safeParse({ messages: [{ role: "user", content: "x".repeat(4001) }], context: null }).success).toBe(false);
    expect(coachRequestSchema.safeParse({ messages: [{ role: "assistant", content: "x" }], context: null }).success).toBe(false);
    expect(coachRequestSchema.safeParse({ messages: [], context: null }).success).toBe(false);
  });
});

async function readStream(res: Response) {
  const text = await res.text();
  return text
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { t: string; text?: string; code?: string });
}

describe("streamCoachReply", () => {
  const request = { system: buildCoachSystem(context), messages: [{ role: "user" as const, content: "How's my squat?" }], maxTokens: 100, effort: "low" as const };

  it("streams deltas then done, grounded in the context", async () => {
    const res = streamCoachReply({ provider: createFakeProvider({ chunkDelayMs: 0 }), request, clientSignal: new AbortController().signal });
    expect(res.headers.get("content-type")).toContain("ndjson");
    const events = await readStream(res);
    expect(events.at(-1)).toEqual({ t: "done" });
    const text = events.filter((e) => e.t === "delta").map((e) => e.text).join("");
    expect(text).toContain("How's my squat?");
    expect(text).toContain("Credo Score:");
  });

  it("reports provider failures and refunds when nothing was sent", async () => {
    let refunded = 0;
    const res = streamCoachReply({
      provider: createFakeProvider({ chunkDelayMs: 0 }),
      request: { ...request, messages: [{ role: "user", content: "[fake:refuse]" }] },
      clientSignal: new AbortController().signal,
      onEmptyFailure: async () => void refunded++,
    });
    const events = await readStream(res);
    expect(events).toEqual([expect.objectContaining({ t: "error", code: "refused" })]);
    expect(refunded).toBe(1);

    const mid = await readStream(
      streamCoachReply({
        provider: createFakeProvider({ chunkDelayMs: 0 }),
        request: { ...request, messages: [{ role: "user", content: "[fake:overloaded] go" }] },
        clientSignal: new AbortController().signal,
        onEmptyFailure: async () => void refunded++,
      }),
    );
    expect(mid.at(-1)).toEqual(expect.objectContaining({ t: "error", code: "overloaded", retryable: true }));
    expect(mid.some((e) => e.t === "delta")).toBe(true);
    expect(refunded).toBe(1);
  });

  it("does not refund a client abort, even before the first token (quota bypass)", async () => {
    const client = new AbortController();
    let refunded = 0;
    const slow = createFakeProvider({ chunkDelayMs: 200 });
    const res = streamCoachReply({ provider: slow, request, clientSignal: client.signal, onEmptyFailure: async () => void refunded++ });
    const reader = res.body!.getReader();
    const pending = reader.read();
    client.abort();
    await pending.catch(() => {});
    await new Promise((r) => setTimeout(r, 300));
    expect(refunded).toBe(0);
  });

  it("aborts upstream when the client disconnects", async () => {
    const client = new AbortController();
    let sawAbort = false;
    const provider = createFakeProvider({ chunkDelayMs: 20 });
    const wrapped = {
      ...provider,
      async *streamText(r: Parameters<typeof provider.streamText>[0]) {
        r.signal?.addEventListener("abort", () => (sawAbort = true));
        yield* provider.streamText(r);
      },
    };
    const res = streamCoachReply({ provider: wrapped, request, clientSignal: client.signal });
    const reader = res.body!.getReader();
    await reader.read();
    client.abort();
    await reader.cancel();
    await new Promise((r) => setTimeout(r, 50));
    expect(sawAbort).toBe(true);
  });

  it("times out", async () => {
    const res = streamCoachReply({
      provider: createFakeProvider({ chunkDelayMs: 50 }),
      request,
      clientSignal: new AbortController().signal,
      timeoutMs: 30,
    });
    const events = await readStream(res);
    expect(events.at(-1)).toEqual(expect.objectContaining({ t: "error", code: "timeout" }));
  });
});

const PLAN: PlanRequest = {
  daysPerWeek: 3,
  sessionMinutes: 60,
  focus: "longevity",
  equipment: ["barbell", "dumbbell", "bench", "rack", "pull_up_bar", "kettlebell"],
  notes: "",
  experience: "intermediate",
  favorites: ["kettlebell_swing"],
  avoided: ["back_squat"],
};

describe("plan generation", () => {
  it("sends the filtered catalogue with favourites marked", () => {
    const catalogue = planCatalogue(PLAN.equipment, { favorites: PLAN.favorites, avoided: PLAN.avoided });
    const msg = buildPlanUserMessage(PLAN, catalogue);
    expect(msg).toContain("Days per week: 3");
    const parsed = parseCatalogue(msg);
    expect(parsed.length).toBe(catalogue.length);
    expect(parsed.some((e) => e.id === "back_squat")).toBe(false);
    expect(parsed.find((e) => e.id === "kettlebell_swing")?.favorite).toBe(true);
  });

  it("returns the fake model's plan when it meets the rules", async () => {
    const result = await generatePlan({ provider: createFakeProvider({ chunkDelayMs: 0 }), request: PLAN, context, id: "p1", now: 1 });
    expect(result.origin).toBe("ai");
    expect(result.program.source).toBe("ai");
    expect(result.program.days).toHaveLength(3);
    expect(programSchema.safeParse(result.program).success).toBe(true);
    const ids = result.program.days.flatMap((d) => d.exercises.map((e) => e.exerciseId));
    expect(ids).toContain("kettlebell_swing");
    expect(ids).not.toContain("back_squat");
    // A loaded carry is in the week (the engine picks which one).
    expect(ids.some((id) => getExercise(id)?.pattern === "carry")).toBe(true);
  });

  it("repairs once when the first answer breaks a rule", async () => {
    const calls: number[] = [];
    const provider = createFakeProvider({
      chunkDelayMs: 0,
      json: (req, call) => {
        calls.push(call);
        if (call === 0) {
          const plan = defaultFakePlan(req) as { days: Array<{ exercises: Array<{ exerciseId: string }> }> };
          const carries = new Set(parseCatalogue(req.messages[0]!.content).filter((e) => e.pattern === "carry").map((e) => e.id));
          for (const d of plan.days) d.exercises = d.exercises.filter((e) => !carries.has(e.exerciseId));
          return plan;
        }
        expect(req.messages.at(-1)!.content).toContain("No loaded carry");
        return defaultFakePlan(req);
      },
    });
    const result = await generatePlan({ provider, request: PLAN, context, id: "p2", now: 1 });
    expect(calls).toEqual([0, 1]);
    expect(result.origin).toBe("repaired");
  });

  it("falls back to the rule engine when the repair fails too", async () => {
    const provider = createFakeProvider({ chunkDelayMs: 0, json: () => ({ name: "x", days: [{ label: "x", exercises: [{ exerciseId: "made_up" }] }] }) });
    const result = await generatePlan({ provider, request: PLAN, context, id: "p3", now: 1 });
    expect(result.origin).toBe("fallback");
    expect(result.notice).toBe(FALLBACK_NOTICE);
    expect(result.program.source).toBe("adaptive");
    expect(result.program.id).toBe("p3");
    expect(result.dropped).toContain("made_up");
    expect(programSchema.safeParse(result.program).success).toBe(true);
    expect(result.program.days.flatMap((d) => d.exercises.map((e) => e.exerciseId))).not.toContain("back_squat");
  });

  it("falls back with a different notice when the provider is down, and rethrows aborts", async () => {
    const down = createFakeProvider({ json: () => { throw new AiError("overloaded"); } });
    const result = await generatePlan({ provider: down, request: PLAN, context, id: "p4", now: 1 });
    expect(result.origin).toBe("fallback");
    expect(result.notice).toBe(FALLBACK_NOTICE_BUSY);

    const aborted = createFakeProvider({ json: () => { throw new AiError("aborted"); } });
    await expect(generatePlan({ provider: aborted, request: PLAN, context, id: "p5", now: 1 })).rejects.toThrow(AiError);
  });
});

describe("share snapshot schema", () => {
  const data = heavyUser();
  it("accepts real snapshots", () => {
    expect(shareSnapshotSchema.safeParse(workoutShareSnapshot(data.workouts.at(-1)!, data)).success).toBe(true);
    expect(shareSnapshotSchema.safeParse(programShareSnapshot(data.programs[0]!)).success).toBe(true);
  });

  it("rejects extra keys, unknown kinds and oversized strings", () => {
    const w = workoutShareSnapshot(data.workouts.at(-1)!, data);
    expect(shareSnapshotSchema.safeParse({ ...w, userId: "x" }).success).toBe(false);
    expect(shareSnapshotSchema.safeParse({ ...w, kind: "profile" }).success).toBe(false);
    expect(shareSnapshotSchema.safeParse({ ...w, name: "x".repeat(500) }).success).toBe(false);
    expect(shareSnapshotSchema.safeParse({ ...programShareSnapshot(data.programs[0]!), days: [] }).success).toBe(false);
  });
});

describe("isLikelyBot", () => {
  const h = (ua: string, extra: Record<string, string> = {}) => new Headers({ "user-agent": ua, ...extra });
  it("ignores crawlers, unfurlers, scripts and prefetches", () => {
    expect(isLikelyBot(h("Slackbot-LinkExpanding 1.0"))).toBe(true);
    expect(isLikelyBot(h("facebookexternalhit/1.1"))).toBe(true);
    expect(isLikelyBot(h("curl/8.0"))).toBe(true);
    expect(isLikelyBot(h(""))).toBe(true);
    expect(isLikelyBot(h("Mozilla/5.0 (iPhone) Safari/604.1", { "sec-purpose": "prefetch" }))).toBe(true);
  });
  it("counts people", () => {
    expect(isLikelyBot(h("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1"))).toBe(false);
  });
});
