import { describe, expect, it } from "vitest";
import { DAY, at, benchmark, emptyData, profile, workout } from "../testing/fixtures";
import type { UserData } from "../types";
import { STRENGTH_SUBSCORES, demographicContext, pullupAddedLoadE1rm, strengthBreakdown, strengthScore } from "./strength";

const ASOF = at(2026, 11, 27); // profile born 1986 → 40
const base = (over: Partial<UserData> = {}) => emptyData({ profile: profile(), ...over });
const sub = (b: ReturnType<typeof strengthBreakdown>, key: string) => b.subscores.find((s) => s.key === key)!;

describe("strength score", () => {
  it("weights subscores 15/15/15/15/10/10/10/10", () => {
    expect(STRENGTH_SUBSCORES.map((s) => s.weight)).toEqual([0.15, 0.15, 0.15, 0.15, 0.1, 0.1, 0.1, 0.1]);
    expect(STRENGTH_SUBSCORES.reduce((a, s) => a + s.weight, 0)).toBeCloseTo(1, 10);
  });

  it("is null with no data, no profile, or only one subscore", () => {
    expect(strengthScore(base(), ASOF).score).toBeNull();
    expect(strengthScore(emptyData({ workouts: [workout(ASOF - DAY, [{ id: "bench_press", sets: [[100, 1]] }])] }), ASOF).score).toBeNull();
    const one = strengthBreakdown(base({ workouts: [workout(ASOF - DAY, [{ id: "bench_press", sets: [[100, 1]] }])] }), ASOF);
    expect(one.score.score).toBeNull();
    expect(sub(one, "upper_push").score).not.toBeNull();
    expect(one.score.components).toHaveLength(1);
  });

  it("places a 40-year-old 84 kg intermediate male benching 100 kg (1RM) in the upper quartile", () => {
    const b = strengthBreakdown(base({ workouts: [workout(ASOF - DAY, [{ id: "bench_press", sets: [[100, 1]] }])] }), ASOF);
    const s = sub(b, "upper_push");
    // 100/84 = 1.19 × BW; StrengthStandards.swift 40–49: p75 1.10, p90 1.30 → ~82nd.
    expect(s.relativeStrength).toBeCloseTo(1.19, 2);
    expect(s.percentile).toBeGreaterThan(75);
    expect(s.percentile).toBeLessThan(90);
    // A 100 kg working set of 5 is a ~117 kg e1RM — near the 95th.
    const five = strengthBreakdown(base({ workouts: [workout(ASOF - DAY, [{ id: "bench_press", sets: [[100, 5]] }])] }), ASOF);
    expect(sub(five, "upper_push").percentile).toBeGreaterThan(90);
    // An intermediate around a 0.9–1.0 × BW bench lands at the 50th–70th.
    const mid = strengthBreakdown(base({ workouts: [workout(ASOF - DAY, [{ id: "bench_press", sets: [[70, 6]] }])] }), ASOF);
    expect(sub(mid, "upper_push").percentile).toBeGreaterThanOrEqual(50);
    expect(sub(mid, "upper_push").percentile).toBeLessThanOrEqual(70);
  });

  it("scores every subscore from logged sets and benchmarks", () => {
    const w = workout(ASOF - 3 * DAY, [
      { id: "bench_press", sets: [[80, 5]] },
      { id: "pullup", sets: [[0, 8]] },
      { id: "back_squat", sets: [[100, 5]] },
      { id: "trap_bar_deadlift", sets: [[130, 5]] },
      { id: "plank", sets: [{ durationS: 90 }] },
      { id: "dead_hang", sets: [{ durationS: 60 }] },
      { id: "farmer_carry", sets: [{ kg: 32, distanceM: 40 }] },
      { id: "push_up", sets: [[0, 25]] },
    ]);
    const b = strengthBreakdown(base({ workouts: [w] }), ASOF);
    for (const s of b.subscores) {
      expect(s.score, s.key).not.toBeNull();
      expect(s.score!, s.key).toBeGreaterThan(0);
      expect(s.score!, s.key).toBeLessThanOrEqual(100);
    }
    expect(b.score.score).toBeGreaterThan(30);
    expect(b.score.score).toBeLessThan(90);
    expect(b.score.components).toHaveLength(8);
    expect(b.percentile).toBe(b.score.score);
    expect(sub(b, "upper_pull").keyLift!.id).toBe("pullup");
    expect(sub(b, "carry").relativeStrength).toBeCloseTo(32 / 84, 6);
    expect(b.score.label).not.toBe("Not scored yet");
  });

  it("counts bodyweight pull-ups for Upper Pull via added-load equivalent", () => {
    expect(pullupAddedLoadE1rm(84, 0, 10)).toBeCloseTo(28, 6);
    expect(pullupAddedLoadE1rm(84, 0, 1)).toBeCloseTo(2.8, 6);
    expect(pullupAddedLoadE1rm(84, 20, 5)).toBeCloseTo(104 * (1 + 5 / 30) - 84, 6);
    const few = strengthBreakdown(base({ workouts: [workout(ASOF - DAY, [{ id: "pullup", sets: [[0, 3]] }])] }), ASOF);
    const many = strengthBreakdown(base({ workouts: [workout(ASOF - DAY, [{ id: "pullup", sets: [[0, 12]] }])] }), ASOF);
    expect(sub(few, "upper_pull").score!).toBeGreaterThan(0);
    expect(sub(many, "upper_pull").score!).toBeGreaterThan(sub(few, "upper_pull").score!);
  });

  it("uses only the last 90 days and the bodyweight at the time", () => {
    const old = workout(ASOF - 120 * DAY, [{ id: "bench_press", sets: [[120, 1]] }]);
    expect(sub(strengthBreakdown(base({ workouts: [old] }), ASOF), "upper_push").score).toBeNull();
    const heavier = workout(ASOF - DAY, [{ id: "bench_press", sets: [[100, 1]] }], { bodyMassKg: 100 });
    expect(sub(strengthBreakdown(base({ workouts: [heavier] }), ASOF), "upper_push").relativeStrength).toBeCloseTo(1.0, 6);
  });

  it("averages push-ups and pull-ups for Endurance", () => {
    const b = strengthBreakdown(base({ benchmarkResults: [benchmark("push_ups", 15, ASOF - DAY), benchmark("pull_ups", 5, ASOF - DAY)] }), ASOF);
    // 40–49 male: 15 push-ups = p50, 5 pull-ups = p50.
    expect(sub(b, "endurance").percentile).toBeCloseTo(50, 6);
  });

  it("raises the score monotonically as lifts improve", () => {
    let prev = -1;
    for (const kg of [40, 60, 80, 100, 120, 140]) {
      const s = strengthScore(
        base({ workouts: [workout(ASOF - DAY, [{ id: "bench_press", sets: [[kg, 5]] }, { id: "back_squat", sets: [[kg * 1.2, 5]] }])] }),
        ASOF,
      ).score!;
      expect(s).toBeGreaterThanOrEqual(prev);
      prev = s;
    }
    expect(prev).toBe(100);
  });

  it("describes the cohort", () => {
    expect(demographicContext({ sex: "male", age: 42, bodyMassKg: 84, experience: "intermediate" })).toBe("M, 40–44, 84 kg, Intermediate");
    expect(demographicContext({ sex: "female", age: 63, bodyMassKg: 83.9146, experience: null }, "lb")).toBe("F, 60+, 185 lb");
    expect(strengthBreakdown(base(), ASOF).demographic).toBe("M, 40–44, 84 kg, Intermediate");
  });
});
