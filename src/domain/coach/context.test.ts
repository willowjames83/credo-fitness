import { describe, expect, it } from "vitest";
import { emptyData, profile } from "../testing/fixtures";
import { COACH_CONTEXT_LIMITS as L, buildCoachContext, renderCoachContext } from "./context";
import { coachSuggestions } from "./suggestions";
import { ASOF, heavyUser } from "./testing";

describe("buildCoachContext", () => {
  it("captures the numbers that matter for a heavy user", () => {
    const ctx = buildCoachContext(heavyUser(), ASOF);
    expect(ctx.profile?.name).toBe("Alex");
    expect(ctx.profile?.age).toBe(40);
    expect(ctx.scores.credo).not.toBeNull();
    expect(ctx.scores.pillars.map((p) => p.pillar)).toEqual(["strength", "cardio", "stability", "nutrition"]);
    expect(ctx.strength.keyLifts.map((k) => k.name)).toContain("Back Squat");
    expect(ctx.program?.name).toBeTruthy();
    expect(ctx.program?.nextDay?.exercises.length).toBeGreaterThan(0);
    expect(ctx.workouts[0]!.date >= ctx.workouts.at(-1)!.date).toBe(true);
    expect(ctx.workouts[0]!.exercises.find((e) => e.name === "Farmer Carry")?.best?.distanceM).toBe(40);
    expect(ctx.cardio.zone2Weekly).toHaveLength(4);
    expect(ctx.cardio.recent.length).toBeGreaterThan(0);
    expect(ctx.vo2max?.value).toBe(44);
    expect(ctx.protein.targetG).toBeGreaterThan(0);
    expect(ctx.protein.days).toHaveLength(7);
    expect(ctx.protein.daysLogged7).toBe(7);
    expect(ctx.protein.adherence7).toBeGreaterThan(0);
    expect(ctx.exercises.favorites).toEqual(expect.arrayContaining(["Bench Press"]));
    expect(ctx.exercises.avoided).toEqual(["Leg Press"]);
    expect(ctx.recovery).toHaveLength(6);
    expect(ctx.benchmarks.map((b) => b.id)).toEqual(["plank", "dead_hang", "vo2max"]);
    expect(ctx.stability.sessions28).toBeGreaterThan(0);
  });

  it("stays within every bound", () => {
    const ctx = buildCoachContext(heavyUser(), ASOF);
    expect(ctx.workouts.length).toBeLessThanOrEqual(L.workouts);
    for (const w of ctx.workouts) {
      expect(w.exercises.length).toBeLessThanOrEqual(L.exercisesPerWorkout);
      expect(w.name.length).toBeLessThanOrEqual(L.name);
    }
    expect(ctx.prs.length).toBeLessThanOrEqual(L.prs);
    expect(ctx.cardio.recent.length).toBeLessThanOrEqual(L.cardio);
    expect(ctx.insights.length).toBeLessThanOrEqual(L.insights);
    expect(JSON.stringify(ctx).length).toBeLessThan(24_000);
  });

  it("only looks at the last 28 days of sessions", () => {
    const ctx = buildCoachContext(heavyUser(), ASOF);
    const cutoff = new Date(ASOF - 28 * 86_400_000).toISOString().slice(0, 10);
    for (const w of ctx.workouts) expect(w.date >= cutoff).toBe(true);
  });

  it("reports the days the program actually has, not its stored daysPerWeek", () => {
    const data = heavyUser();
    const id = data.programState!.activeProgramId!;
    data.programs = data.programs.map((p) => (p.id === id ? { ...p, daysPerWeek: 6 } : p));
    const ctx = buildCoachContext(data, ASOF);
    expect(ctx.program?.daysPerWeek).toBe(data.programs.find((p) => p.id === id)!.days.length);
  });

  it("adds this week's training volume, block and preferences on request", () => {
    const data = heavyUser();
    expect(buildCoachContext(data, ASOF).training).toBeUndefined();
    const ctx = buildCoachContext(data, ASOF, { training: true });
    const t = ctx.training!;
    expect(t.week).toMatch(/^\d{4}-W\d{2}$/);
    expect(t.effort).toMatch(/1–2 reps in reserve/);
    expect(t.preferences.summary).toMatch(/^[A-Z][a-z/ +]+, \d × \d+ min, (strength|balanced|hypertrophy), [\d–]+ reps, /);
    expect(t.muscles.length).toBeLessThanOrEqual(L.muscles);
    expect(t.muscles.map((m) => m.muscle)).toContain("chest");
    for (const m of t.muscles) {
      expect(m.projected).toBeGreaterThanOrEqual(m.logged - 1e-9);
      expect(["excluded", "below", "in", "above"]).toContain(m.status);
    }
    expect(t.totals.projected).toBeCloseTo(t.totals.logged + t.totals.remaining, 5);
    if (data.programState?.activeProgramId) expect(t.block?.detail).toBeTruthy();
    // Bounded: the section stays small.
    expect(JSON.stringify(t).length).toBeLessThan(4_000);
    const text = renderCoachContext(ctx);
    expect(text).toContain("## Training volume this week");
    expect(text).toContain("Effort standard: 1–2 reps in reserve");
    expect(text).toMatch(/chest [\d.]+\/[\d.]+ \(/);
    expect(text).not.toMatch(/(\d+)–\1\b/);
  });

  it("is honest with no data", () => {
    const ctx = buildCoachContext(emptyData(), ASOF);
    expect(ctx.profile).toBeNull();
    expect(ctx.scores.credo).toBeNull();
    expect(ctx.workouts).toEqual([]);
    expect(ctx.protein.adherence7).toBeNull();
    expect(renderCoachContext(ctx)).toContain("No profile yet");
  });
});

describe("renderCoachContext", () => {
  it("formats in the user's units", () => {
    const data = heavyUser();
    const lb = renderCoachContext(buildCoachContext(data, ASOF));
    expect(lb).toMatch(/Back Squat \d+(\.\d)? lb/);
    expect(lb).toContain("Units: lb, mi");
    expect(lb).toMatch(/Farmer Carry 1 set, best \d+(\.\d)? lb × 40 m/);
    expect(lb).toMatch(/volume [\d,]+ lb/);

    const kg = renderCoachContext(
      buildCoachContext({ ...data, profile: profile({ units: { mass: "kg", distance: "km" } }) }, ASOF),
    );
    expect(kg).toMatch(/Back Squat \d+(\.\d)? kg/);
    expect(kg).not.toMatch(/\d lb/);
  });

  it("names protein as the only nutrition number and never mentions calories", () => {
    const text = renderCoachContext(buildCoachContext(heavyUser(), ASOF));
    expect(text).toContain("Protein (the only nutrition number Credo tracks)");
    expect(text.toLowerCase()).not.toContain("calorie");
    expect(text).toContain("Avoided (never recommend): Leg Press");
  });

  it("says a rep record is a rep record, not an estimated 1RM", () => {
    const ctx = buildCoachContext(heavyUser(), ASOF);
    const rep = { exercise: "Hammer Curl", e1rmKg: 18, previousE1rmKg: null, massKg: 14, reps: 12, at: ASOF, kind: "reps" as const, previousReps: 10 };
    const text = renderCoachContext({ ...ctx, prs: [rep] });
    expect(text).toMatch(/Hammer Curl: [\d.]+ lb × 12, rep record \(was 10 reps\)/);
    expect(text).not.toMatch(/Hammer Curl.*e1RM/);
  });

  it("is deterministic", () => {
    const ctx = buildCoachContext(heavyUser(), ASOF);
    expect(renderCoachContext(ctx)).toBe(renderCoachContext(structuredClone(ctx)));
  });
});

describe("coachSuggestions", () => {
  it("draws on the athlete's situation", () => {
    const s = coachSuggestions(buildCoachContext(heavyUser(), ASOF));
    expect(s[0]!.key).toBe("today");
    expect(s.length).toBeLessThanOrEqual(4);
    expect(new Set(s.map((x) => x.key)).size).toBe(s.length);
  });

  it("falls back to general prompts with no data", () => {
    const s = coachSuggestions(null);
    expect(s.map((x) => x.key)).toEqual(["week", "plan"]);
  });
});
