import { describe, expect, it } from "vitest";
import { DAY, at, benchmark, emptyData, profile, workout } from "../testing/fixtures";
import type { Workout } from "../types";
import { detectDeload, detectPlateau, insightsFor, progressionInsights } from "./insights";
import { exerciseHistory } from "./e1rm";

const T0 = at(2026, 1, 5);

/** n sessions of an exercise, every `gap` days, with a load/reps/rir generator. */
function series(id: string, n: number, f: (i: number) => [number, number, number | null], gap = 3, start = T0): Workout[] {
  return Array.from({ length: n }, (_, i) => {
    const [kg, reps, rir] = f(i);
    return workout(start + i * gap * DAY, [{ id, sets: [[kg, reps], [kg, reps]], rir }]);
  });
}

describe("detectors", () => {
  it("detects a deload: flat e1RM with low RIR", () => {
    const h = exerciseHistory(series("bench_press", 4, (i) => [80 + (i === 0 ? 0 : 0), 5, 0]), "bench_press");
    expect(detectDeload(h)).toBe(true);
    const easy = exerciseHistory(series("bench_press", 4, () => [80, 5, 3]), "bench_press");
    expect(detectDeload(easy)).toBe(false);
    expect(detectDeload(h.slice(0, 2))).toBe(false);
  });

  it("detects a plateau only for compounds over 4+ weeks", () => {
    const ws = series("back_squat", 10, (i) => [100 + (i < 2 ? i * 2.5 : 10), 5, 2], 4);
    const h = exerciseHistory(ws, "back_squat");
    const asOf = ws[ws.length - 1]!.startedAt + DAY;
    expect(detectPlateau(h, asOf, true)).toBe(true);
    expect(detectPlateau(h, asOf, false)).toBe(false);
    expect(detectPlateau(h.slice(0, 3), asOf, true)).toBe(false);
  });
});

describe("progressionInsights", () => {
  it("reports an accessory lift's rep record, not a new estimated 1RM", () => {
    const ws = [
      workout(T0, [{ id: "hammer_curl", sets: [[14, 10], [14, 9]], rir: 2 }]),
      workout(T0 + 3 * DAY, [{ id: "hammer_curl", sets: [[14, 12], [14, 10]], rir: 2 }]),
    ];
    const ins = progressionInsights(emptyData({ workouts: ws }), T0 + 4 * DAY, { unit: "kg" }).filter((i) => i.kind === "pr");
    expect(ins).toHaveLength(1);
    expect(ins[0]!.title).toBe("Rep record: 14 kg × 12");
    expect(ins[0]!.detail).toMatch(/^2 more reps/);
    // Heavier for fewer reps than prescribed (10–12) raises the e1RM but is no record for an accessory.
    const heavier = [...ws, workout(T0 + 6 * DAY, [{ id: "hammer_curl", sets: [[18, 8]], rir: 2, target: { repMin: 10, repMax: 12 } }])];
    expect(progressionInsights(emptyData({ workouts: heavier }), T0 + 7 * DAY).filter((i) => i.kind === "pr")).toEqual([]);
  });

  it("reports a PR within a week", () => {
    const ws = series("bench_press", 3, (i) => [80 + i * 2.5, 5, 1]);
    const asOf = ws[2]!.startedAt + DAY;
    const ins = progressionInsights(emptyData({ workouts: ws }), asOf);
    const pr = ins.find((i) => i.kind === "pr")!;
    expect(pr.exerciseId).toBe("bench_press");
    expect(pr.currentKg).toBeCloseTo(85 * (1 + 5 / 30), 6);
    expect(pr.title).toContain("99.2 kg");
    // A week and a half later it is no longer news.
    expect(progressionInsights(emptyData({ workouts: ws }), asOf + 10 * DAY).some((i) => i.kind === "pr")).toBe(false);
  });

  it("does not call the first session a PR but counts benchmark baselines", () => {
    const ws = series("bench_press", 1, () => [80, 5, 1]);
    expect(progressionInsights(emptyData({ workouts: ws }), T0 + DAY).some((i) => i.kind === "pr")).toBe(false);
    const withBench = emptyData({ workouts: ws, benchmarkResults: [benchmark("bench_press", 85, T0 - 10 * DAY)] });
    expect(progressionInsights(withBench, T0 + DAY).some((i) => i.kind === "pr")).toBe(true);
  });

  // The increase now mirrors the engine's own next-session target (double progression: every set
  // at the top of the 6–8 range at 3 RIR → +5%, at 2 RIR → +2.5%), so the sessions hit 8 reps.
  it("reports the increase the engine applies next session", () => {
    const ws = series("back_squat", 3, () => [100, 8, 3]);
    const ins = progressionInsights(emptyData({ workouts: ws }), ws[2]!.startedAt + DAY);
    const inc = ins.find((i) => i.kind === "increase")!;
    expect(inc.currentKg).toBe(100);
    expect(inc.suggestedKg).toBe(105);
    const upper = progressionInsights(emptyData({ workouts: series("bench_press", 3, () => [80, 8, 2]) }), T0 + 7 * DAY);
    expect(upper.find((i) => i.kind === "increase")!.suggestedKg).toBe(82.5);
  });

  it("suggests a deload and suppresses the increase", () => {
    const ws = series("bench_press", 4, () => [80, 5, 0]);
    const ins = progressionInsights(emptyData({ workouts: ws }), ws[3]!.startedAt + DAY);
    expect(ins.map((i) => i.kind)).toEqual(["deload"]);
    expect(ins[0]!.suggestedKg).toBe(72.5);
  });

  it("reports milestones and sorts by priority", () => {
    const ws = [...series("rdl", 10, (i) => [60 + i * 2.5, 8, 2], 2), ...series("bench_press", 3, (i) => [80 + i * 2.5, 5, 1], 2)];
    const asOf = Math.max(...ws.map((w) => w.startedAt)) + DAY;
    const ins = progressionInsights(emptyData({ workouts: ws }), asOf);
    expect(ins.some((i) => i.kind === "milestone" && i.exerciseId === "rdl" && i.title === "10 sessions tracked")).toBe(true);
    const order = ins.map((i) => ["pr", "increase", "deload", "plateau", "milestone"].indexOf(i.kind));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(insightsFor(emptyData({ workouts: ws }), "rdl", asOf).every((i) => i.exerciseId === "rdl")).toBe(true);
  });

  it("formats in the user's unit, with loads rounded to that unit's plates", () => {
    const ws = series("back_squat", 3, () => [102.0582, 8, 3]);
    const lb = profile({ units: { mass: "lb", distance: "mi" } });
    const ins = progressionInsights(emptyData({ workouts: ws, profile: lb }), ws[2]!.startedAt + DAY, { unit: "lb" });
    expect(ins.find((i) => i.kind === "increase")!.title).toBe("+10 → 235 lb");
  });

  it("says nothing about a lift not trained for four weeks", () => {
    const ws = series("bench_press", 4, () => [80, 5, 0]);
    const last = ws[3]!.startedAt;
    expect(progressionInsights(emptyData({ workouts: ws }), last + 27 * DAY).map((i) => i.kind)).toEqual(["deload"]);
    expect(progressionInsights(emptyData({ workouts: ws }), last + 29 * DAY)).toEqual([]);
  });

  it("returns nothing without history", () => {
    expect(progressionInsights(emptyData(), T0)).toEqual([]);
  });
});
