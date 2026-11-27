import { describe, expect, it } from "vitest";
import type { BenchmarkId } from "../types";
import { BENCHMARKS, BENCHMARK_BY_ID, CREDO_TEN, getBenchmark, liftBenchmarksFor } from "./benchmarks";
import { getExercise } from "./exercises";

const ALL_IDS: BenchmarkId[] = [
  "hex_bar_deadlift",
  "back_squat",
  "bench_press",
  "pull_ups",
  "push_ups",
  "dead_hang",
  "farmer_carry",
  "plank",
  "row_1000m",
  "norwegian_4x4",
  "vo2max",
  "single_leg_balance",
  "wall_sit",
];

describe("benchmarks", () => {
  it("defines all 13 benchmark ids exactly once", () => {
    expect(BENCHMARKS.map((b) => b.id).sort()).toEqual([...ALL_IDS].sort());
    expect(BENCHMARK_BY_ID.size).toBe(13);
  });

  it("has ten Credo Ten tests in the Swift order", () => {
    expect(CREDO_TEN.map((b) => b.id)).toEqual(ALL_IDS.slice(0, 10));
  });

  it("gives every benchmark clear test steps and consistent metadata", () => {
    for (const b of BENCHMARKS) {
      expect(b.howToTest.length, b.id).toBeGreaterThanOrEqual(3);
      for (const step of b.howToTest) expect(step.length, b.id).toBeGreaterThan(15);
      if (b.linkedExerciseId) expect(getExercise(b.linkedExerciseId), b.id).toBeDefined();
    }
    expect(getBenchmark("row_1000m").lowerIsBetter).toBe(true);
    expect(BENCHMARKS.filter((b) => b.lowerIsBetter).map((b) => b.id)).toEqual(["row_1000m"]);
    expect(getBenchmark("hex_bar_deadlift").linkedExerciseId).toBe("trap_bar_deadlift");
    expect(getBenchmark("farmer_carry").relativeToBodyweight).toBe(true);
    expect(() => getBenchmark("nope" as BenchmarkId)).toThrow();
  });

  it("maps lift benchmarks to exercises", () => {
    expect(liftBenchmarksFor("trap_bar_deadlift")).toEqual(["hex_bar_deadlift"]);
    expect(liftBenchmarksFor("bench_press")).toEqual(["bench_press"]);
    expect(liftBenchmarksFor("ohp")).toEqual([]);
  });
});
