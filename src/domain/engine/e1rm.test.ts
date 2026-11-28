import { describe, expect, it } from "vitest";
import { at, benchmark, workout } from "../testing/fixtures";
import { bestE1rm, e1rmSources, effectiveReps, epley, exerciseHistory, loadForReps, loggedExerciseIds, performedE1rm, setE1rm, setRirs } from "./e1rm";

describe("epley", () => {
  it("follows w × (1 + r/30) with a single as the load itself", () => {
    expect(epley(100, 5)).toBeCloseTo(116.667, 3);
    expect(epley(100, 1)).toBe(100);
    expect(epley(100, 0)).toBe(0);
    expect(epley(0, 10)).toBe(0);
    expect(epley(60, 10)).toBeCloseTo(80, 6);
  });

  it("inverts", () => {
    expect(loadForReps(116.667, 5)).toBeCloseTo(100, 2);
    expect(loadForReps(100, 1)).toBe(100);
    expect(loadForReps(0, 5)).toBe(0);
    expect(setE1rm({ massKg: 100, reps: null })).toBe(0);
  });
});

describe("bestE1rm", () => {
  const w1 = workout(at(2026, 1, 5), [{ id: "bench_press", sets: [[80, 8], [85, 5], [85, 4]] }]);
  const w2 = workout(at(2026, 2, 5), [{ id: "bench_press", sets: [[90, 3]] }]);
  const deleted = workout(at(2026, 2, 6), [{ id: "bench_press", sets: [[150, 5]] }], { deletedAt: 1 });

  it("finds the best set across workouts", () => {
    const best = bestE1rm([w1, w2, deleted], "bench_press")!;
    // 80×8 = 101.33, 85×5 = 99.17, 90×3 = 99.0
    expect(best.e1rmKg).toBeCloseTo(101.333, 3);
    expect(best.workoutId).toBe(w1.id);
    expect(best.set).toEqual({ massKg: 80, reps: 8 });
  });

  it("respects since/asOf windows", () => {
    expect(bestE1rm([w1, w2], "bench_press", { since: at(2026, 2, 1) })!.e1rmKg).toBeCloseTo(99, 6);
    expect(bestE1rm([w1, w2], "bench_press", { asOf: at(2026, 1, 1) })).toBeNull();
    expect(bestE1rm([w1, w2], "squat")).toBeNull();
  });

  it("ignores warm-ups, unchecked and skipped sets", () => {
    const w = workout(at(2026, 1, 5), [{ id: "bench_press", sets: [[100, 5]] }]);
    w.exercises[0]!.sets[0]!.kind = "warmup";
    expect(bestE1rm([w], "bench_press")).toBeNull();
    const w3 = workout(at(2026, 1, 5), [{ id: "bench_press", sets: [[100, 5]] }]);
    w3.exercises[0]!.sets[0]!.completedAt = null;
    expect(bestE1rm([w3], "bench_press")).toBeNull();
    const w4 = workout(at(2026, 1, 5), [{ id: "bench_press", sets: [[100, 5]] }]);
    w4.exercises[0]!.skipped = true;
    expect(bestE1rm([w4], "bench_press")).toBeNull();
  });

  it("treats lift benchmarks (onboarding 1RMs) as sources", () => {
    const b = benchmark("hex_bar_deadlift", 160, at(2026, 1, 1));
    const best = bestE1rm([], "trap_bar_deadlift", { benchmarks: [b] })!;
    expect(best.source).toBe("benchmark");
    expect(best.e1rmKg).toBe(160);
    // Farmer carry benchmarks are loads, not 1RMs.
    expect(bestE1rm([], "farmer_carry", { benchmarks: [benchmark("farmer_carry", 40, at(2026, 1, 1))] })).toBeNull();
    // A better logged set wins.
    const w = workout(at(2026, 1, 10), [{ id: "trap_bar_deadlift", sets: [[150, 5]] }]);
    expect(bestE1rm([w], "trap_bar_deadlift", { benchmarks: [b] })!.source).toBe("set");
    expect(e1rmSources([w], "trap_bar_deadlift", { benchmarks: [b] })).toHaveLength(2);
  });
});

describe("exerciseHistory", () => {
  it("summarises each session", () => {
    const w1 = workout(at(2026, 1, 5), [{ id: "db_bench_press", sets: [[30, 10, 2], [30, 9, 1], [30, 8, 0]] }]);
    const w2 = workout(at(2026, 1, 8), [{ id: "db_bench_press", sets: [[32, 8]], rir: 2 }]);
    const h = exerciseHistory([w2, w1], "db_bench_press");
    expect(h).toHaveLength(2);
    expect(h[0]!.workoutId).toBe(w1.id);
    expect(h[0]!.sets).toBe(3);
    expect(h[0]!.totalReps).toBe(27);
    expect(h[0]!.reps).toEqual([10, 9, 8]);
    // Per-side exercise: both dumbbells count.
    expect(h[0]!.volumeKg).toBe(30 * 27 * 2);
    expect(h[0]!.rir).toBe(0);
    expect(h[0]!.bestSet).toEqual({ massKg: 30, reps: 10 });
    expect(h[1]!.rir).toBe(2);
    expect(h[1]!.topMassKg).toBe(32);
  });

  it("handles bodyweight and timed sets", () => {
    const w = workout(at(2026, 1, 5), [
      { id: "pullup", sets: [[0, 8], [0, 6]] },
      { id: "plank", sets: [{ durationS: 75 }, { durationS: 60 }] },
    ]);
    const pull = exerciseHistory([w], "pullup")[0]!;
    expect(pull.e1rmKg).toBe(0);
    expect(pull.maxReps).toBe(8);
    expect(pull.bestSet).toEqual({ massKg: 0, reps: 8 });
    expect(exerciseHistory([w], "plank")[0]!.maxDurationS).toBe(75);
    expect(loggedExerciseIds([w]).sort()).toEqual(["plank", "pullup"]);
  });
});

describe("RIR-aware e1RM", () => {
  it("credits reps in reserve, capped at 12 total, and leaves RIR-less sets and benchmarks alone", () => {
    expect(effectiveReps(8, 2)).toBe(10);
    expect(effectiveReps(10, 4)).toBe(12);
    expect(effectiveReps(15, 2)).toBe(15);
    expect(effectiveReps(5, null)).toBe(5);
    expect(setE1rm({ massKg: 100, reps: 5, rir: 2 })).toBeCloseTo(100 * (1 + 7 / 30), 6);
    expect(setE1rm({ massKg: 100, reps: 5 })).toBeCloseTo(100 * (1 + 5 / 30), 6);
    expect(performedE1rm({ massKg: 100, reps: 5 })).toBeCloseTo(116.667, 3);
  });

  it("uses the exercise RIR on the last set when sets have none", () => {
    const w = workout(at(2026, 1, 5), [{ id: "bench_press", sets: [[100, 5], [100, 5]], rir: 3 }]);
    expect(setRirs(w.exercises[0]!.sets.map(() => ({ rir: null })), 3)).toEqual([null, 3]);
    expect(bestE1rm([w], "bench_press")!.e1rmKg).toBeCloseTo(100 * (1 + 8 / 30), 6);
    const h = exerciseHistory([w], "bench_press")[0]!;
    expect(h.performedE1rmKg).toBeCloseTo(116.667, 3);
    expect(h.e1rmKg).toBeCloseTo(126.667, 3);
  });
});
