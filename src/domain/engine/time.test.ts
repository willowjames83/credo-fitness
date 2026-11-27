import { describe, expect, it } from "vitest";
import type { ProgramExercise, WorkoutExercise } from "../types";
import { estimateSessionMinutes, estimateSessionSeconds, fitsSession, predictedWarmups, rampCount, setSeconds, sidesPerSet } from "./time";
import { getExercise } from "../catalog/exercises";
import { estimateDurationMin } from "./session";

const pe = (exerciseId: string, sets: number, repMin: number, repMax: number, restS: number, extra: Partial<ProgramExercise> = {}): ProgramExercise => ({ exerciseId, sets, repMin, repMax, restS, ...extra });

describe("time model", () => {
  it("calibrates to a stopwatch-timed 60-minute session (~55 min)", () => {
    const day = [
      pe("back_squat", 4, 6, 6, 180, { role: "main" }),
      pe("bench_press", 4, 8, 8, 150, { role: "main" }),
      pe("barbell_row", 3, 10, 10, 120, { role: "secondary" }),
      pe("rdl", 3, 10, 10, 120, { role: "secondary" }),
      pe("db_curl", 3, 12, 12, 60, { role: "accessory" }),
      pe("plank", 3, 45, 45, 45, { role: "core" }),
    ];
    const m = estimateSessionMinutes(day);
    expect(m).toBeGreaterThanOrEqual(50);
    expect(m).toBeLessThanOrEqual(60);
    // Squat ≈ 16 min with ramps.
    const squat = estimateSessionSeconds(day).blocks[0]!;
    expect(squat.seconds / 60).toBeGreaterThan(12);
    expect(squat.seconds / 60).toBeLessThan(18);
  });

  it("counts unilateral work per side, holds by time, carries by distance", () => {
    expect(sidesPerSet(getExercise("bulgarian_split_squat"))).toBe(2);
    expect(sidesPerSet(getExercise("db_bench_press"))).toBe(1);
    expect(setSeconds(getExercise("side_plank"), 20)).toBe(40);
    expect(setSeconds(getExercise("farmer_carry"), 40)).toBe(40);
    expect(setSeconds(getExercise("bench_press"), 8)).toBe(28);
  });

  it("supersets save time", () => {
    const a = pe("db_curl", 3, 10, 12, 60);
    const b = pe("tricep_pushdown", 3, 10, 12, 60);
    const straight = estimateSessionSeconds([a, b]).totalS;
    const paired = estimateSessionSeconds([{ ...a, supersetGroup: "A" }, { ...b, supersetGroup: "A" }]).totalS;
    expect(paired).toBeLessThan(straight - 60);
  });

  it("ramps scale with load relative to bodyweight, first loaded compound per region only", () => {
    expect([0.3, 0.5, 1.0, 1.5].map(rampCount)).toEqual([0, 1, 2, 3]);
    const w = predictedWarmups([pe("back_squat", 3, 5, 5, 180, { role: "main" }), pe("front_squat", 3, 5, 5, 180, { role: "secondary" }), pe("bench_press", 3, 5, 5, 180, { role: "main" })]);
    expect(w).toEqual([2, 0, 2]);
    expect(predictedWarmups([pe("back_squat", 3, 5, 5, 180, { role: "main" })], { age: 65 })).toEqual([3]);
  });

  it("built workouts use their actual warm-ups and targets; skipped work costs nothing", () => {
    const we: WorkoutExercise = {
      id: "x",
      exerciseId: "bench_press",
      target: { sets: 3, repMin: 8, repMax: 8, restS: 120 },
      sets: [
        { id: "w1", kind: "warmup", massKg: 40, reps: 5 },
        { id: "s1", kind: "working", massKg: 60, reps: 8, targetReps: 8 },
        { id: "s2", kind: "working", massKg: 60, reps: 8, targetReps: 8 },
        { id: "s3", kind: "working", massKg: 60, reps: 8, targetReps: 8 },
      ],
    };
    const s = estimateSessionSeconds([we]).totalS;
    expect(s).toBe(90 + 3 * 28 + 2 * 120 + 90);
    expect(estimateDurationMin([{ ...we, skipped: true }])).toBe(1);
    expect(fitsSession(55, 60)).toBe(true);
    expect(fitsSession(67, 60)).toBe(false);
  });
});
