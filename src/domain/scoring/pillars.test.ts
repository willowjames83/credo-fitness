import { describe, expect, it } from "vitest";
import { DAY, HOUR, at, benchmark, cardio, emptyData, mobility, preferences, profile, protein, workout } from "../testing/fixtures";
import type { BodyMetric } from "../types";
import { cardioScore } from "./cardio";
import { compositeScore, computeScores, weakestPillar } from "./credo";
import { loggingScore, nutritionScore, proteinDayScore } from "./nutrition";
import { stabilityScore } from "./stability";

const ASOF = at(2026, 11, 27, 20); // Friday
const P = profile();

describe("cardioScore", () => {
  it("is null without cardio or VO₂ max", () => {
    const s = cardioScore(emptyData({ profile: P }), ASOF);
    expect(s.score).toBeNull();
    expect(s.label).toBe("Not scored yet");
  });

  it("hits ~90 at target and renormalises without VO₂ max", () => {
    // 150 min zone 2 over 3 sessions this week, plus one session in each of the 3 weeks before.
    const sessions = [
      ...[1, 3, 5].map((d) => cardio(ASOF - d * DAY, { zoneSeconds: [0, 3000, 0, 0, 0], durationS: 3000 })),
      ...[9, 16, 23].map((d) => cardio(ASOF - d * DAY, { zoneSeconds: [0, 1800, 0, 0, 0], durationS: 1800 })),
    ];
    const s = cardioScore(emptyData({ profile: P, preferences: preferences(), cardioSessions: sessions }), ASOF);
    expect(s.components.map((c) => c.key)).toEqual(["zone2", "frequency", "consistency"]);
    expect(s.components.map((c) => c.score)).toEqual([90, 90, 90]);
    expect(s.score).toBe(90);
  });

  it("includes VO₂ max when known", () => {
    const s = cardioScore(
      emptyData({ profile: P, cardioSessions: [cardio(ASOF - DAY, { zoneSeconds: [0, 3000, 0, 0, 0] })], benchmarkResults: [benchmark("vo2max", 52.1, ASOF - 10 * DAY)] }),
      ASOF,
    );
    const v = s.components.find((c) => c.key === "vo2max")!;
    expect(v.score).toBe(90);
    expect(v.weight).toBe(0.2);
    // VO₂ max alone (no sessions) still scores, with zero activity components.
    const only = cardioScore(emptyData({ profile: P, benchmarkResults: [benchmark("vo2max", 52.1, ASOF - DAY)] }), ASOF);
    expect(only.score).toBe(18);
  });

  it("uses the user's zone 2 target", () => {
    const sessions = [cardio(ASOF - DAY, { zoneSeconds: [0, 3600, 0, 0, 0], durationS: 3600 })];
    const lo = cardioScore(emptyData({ profile: P, preferences: preferences({ zone2TargetMinPerWeek: 60 }), cardioSessions: sessions }), ASOF);
    const hi = cardioScore(emptyData({ profile: P, preferences: preferences({ zone2TargetMinPerWeek: 240 }), cardioSessions: sessions }), ASOF);
    expect(lo.components[0]!.score).toBe(90);
    expect(hi.components[0]!.score).toBe(23);
  });
});

describe("stabilityScore", () => {
  it("is null with no workouts or mobility", () => {
    expect(stabilityScore(emptyData(), ASOF).score).toBeNull();
  });

  it("scores warm-ups, core, unilateral and mobility", () => {
    const w1 = workout(ASOF - 2 * DAY, [
      { id: "bird_dog", sets: [[0, 8], [0, 8]] },
      { id: "mcgill_curlup", sets: [[0, 6], [0, 6]] },
      { id: "side_plank", sets: [{ durationS: 20 }, { durationS: 20 }] },
      { id: "bulgarian_split_squat", sets: [[20, 10], [20, 10], [20, 10], [20, 10]] },
    ], { warmupDone: true });
    const w2 = workout(ASOF - 4 * DAY, [{ id: "bench_press", sets: [[80, 5]] }]);
    const mob = [mobility(ASOF - DAY), mobility(ASOF - 3 * DAY, { kind: "balance" }), mobility(ASOF - 5 * DAY, { kind: "yoga" }), mobility(w2.startedAt - HOUR / 2, { kind: "warmup" })];
    const s = stabilityScore(emptyData({ workouts: [w1, w2], mobilitySessions: mob }), ASOF);
    expect(Object.fromEntries(s.components.map((c) => [c.key, c.score]))).toEqual({ warmup: 100, core: 100, unilateral: 100, mobility: 100 });
    expect(s.score).toBe(100);
    expect(s.label).toBe("Resilient");
  });

  it("drops warm-up adherence with no recent sessions and counts partial work", () => {
    const old = workout(ASOF - 30 * DAY, [{ id: "plank", sets: [{ durationS: 60 }] }]);
    const s = stabilityScore(emptyData({ workouts: [old], mobilitySessions: [mobility(ASOF - DAY)] }), ASOF);
    expect(s.components.map((c) => c.key)).toEqual(["core", "unilateral", "mobility"]);
    // core 0, unilateral 0, mobility 1/3 → 33 × 0.2/0.7 = 9.4
    expect(s.score).toBe(9);
  });
});

describe("nutritionScore (protein only)", () => {
  const data = (entries: ReturnType<typeof protein>[]) => emptyData({ profile: P, preferences: preferences(), proteinEntries: entries });
  // Longevity goal, 84 kg → 150 g target.

  it("uses the Swift per-day protein curve", () => {
    expect(proteinDayScore(150, 150)).toBe(100);
    expect(proteinDayScore(135, 150)).toBe(100);
    expect(proteinDayScore(90, 150)).toBeCloseTo(66.667, 3);
    expect(proteinDayScore(180, 150)).toBeCloseTo(80, 6);
    expect(proteinDayScore(300, 150)).toBeCloseTo(60, 9);
    expect(proteinDayScore(100, 0)).toBe(0);
  });

  it("uses the Swift logging table", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(loggingScore)).toEqual([0, 20, 35, 50, 65, 80, 90, 100]);
  });

  it("is null with nothing logged in the window or no target", () => {
    expect(nutritionScore(data([]), ASOF).score).toBeNull();
    expect(nutritionScore(data([protein(ASOF - 20 * DAY, 150)]), ASOF).score).toBeNull();
    expect(nutritionScore(emptyData({ proteinEntries: [protein(ASOF, 100)] }), ASOF).score).toBeNull();
  });

  it("scores 100 for a perfect week and weights 60/40", () => {
    const week = Array.from({ length: 7 }, (_, i) => protein(ASOF - i * DAY - HOUR, 150));
    expect(nutritionScore(data(week), ASOF).score).toBe(100);
    // Three days at half the target: adherence 55.6 → 56, logging 50 → 56 × .6 + 50 × .4 = 53.6.
    const three = [1, 2, 3].map((i) => protein(ASOF - i * DAY, 75));
    const s = nutritionScore(data(three), ASOF);
    expect(s.components.map((c) => c.score)).toEqual([56, 50]);
    expect(s.score).toBe(54);
  });

  it("does not drop in the morning before anything is logged today", () => {
    const week = Array.from({ length: 7 }, (_, i) => protein(at(2026, 11, 26 - i, 12), 150));
    expect(nutritionScore(data(week), at(2026, 11, 27, 7)).score).toBe(100);
  });

  it("respects a manual target", () => {
    const entries = [protein(ASOF - HOUR, 120)];
    const s = nutritionScore(emptyData({ profile: P, preferences: preferences({ proteinTargetG: 120 }), proteinEntries: entries }), ASOF);
    expect(s.components[0]!.score).toBe(100);
  });
});

describe("computeScores", () => {
  it("is null everywhere with no data", () => {
    const s = computeScores(emptyData({ profile: P, preferences: preferences() }), ASOF);
    expect(s.credo).toBeNull();
    expect(s.label).toBe("Not scored yet");
    expect(Object.values(s.pillars).every((p) => p.score === null)).toBe(true);
    expect(weakestPillar(s)).toBeNull();
  });

  it("re-normalises over the pillars that score", () => {
    const pillars = {
      strength: { pillar: "strength" as const, score: 80, label: "", components: [] },
      cardio: { pillar: "cardio" as const, score: null, label: "", components: [] },
      stability: { pillar: "stability" as const, score: 40, label: "", components: [] },
      nutrition: { pillar: "nutrition" as const, score: null, label: "", components: [] },
    };
    // (80 × .35 + 40 × .15) / .5 = 68
    expect(compositeScore(pillars)).toBe(68);
    expect(compositeScore({ ...pillars, cardio: { ...pillars.cardio, score: 60 }, nutrition: { ...pillars.nutrition, score: 100 } })).toBe(
      Math.round(80 * 0.35 + 60 * 0.35 + 40 * 0.15 + 100 * 0.15),
    );
  });

  it("produces 0–100 scores with mixed data and flags the weakest pillar", () => {
    const rhr: BodyMetric = { id: "r", createdAt: 0, updatedAt: 0, day: "2026-11-25", kind: "resting_hr", value: 58, source: "manual" };
    const data = emptyData({
      profile: P,
      preferences: preferences(),
      workouts: [workout(ASOF - DAY, [{ id: "bench_press", sets: [[80, 5]] }, { id: "back_squat", sets: [[100, 5]] }])],
      cardioSessions: [cardio(ASOF - 2 * DAY)],
      proteinEntries: [protein(ASOF - HOUR, 140)],
      bodyMetrics: [rhr],
    });
    const s = computeScores(data, ASOF);
    expect(s.asOf).toBe(ASOF);
    for (const p of Object.values(s.pillars)) {
      expect(p.score).not.toBeNull();
      expect(p.score!).toBeGreaterThanOrEqual(0);
      expect(p.score!).toBeLessThanOrEqual(100);
    }
    expect(s.credo!).toBeGreaterThan(0);
    expect(s.credo!).toBeLessThanOrEqual(100);
    expect(weakestPillar(s)).toBe("stability");
  });
});
