import { describe, expect, it } from "vitest";
import { BENCHMARKS } from "../catalog/benchmarks";
import { benchmarkNormInfo } from "./benchmark-norms";
import { benchmarkPercentile, findNorm, normPercentile, NORMS } from "./norms";

describe("benchmarkNormInfo", () => {
  it("covers every benchmark", () => {
    for (const b of BENCHMARKS) expect(benchmarkNormInfo(b.id).source.length).toBeGreaterThan(0);
  });

  it("uses the standards for lifts and the carry, never flagged as estimates", () => {
    for (const id of ["bench_press", "back_squat", "hex_bar_deadlift", "farmer_carry"] as const) {
      expect(benchmarkNormInfo(id)).toMatchObject({ table: "standards", estimate: false });
    }
  });

  it("reports the estimate flag of the norm table actually used for scoring", () => {
    const who = { sex: "male" as const, age: 42, bodyMassKg: 80 };
    for (const b of BENCHMARKS) {
      const info = benchmarkNormInfo(b.id);
      if (info.table === "standards") continue;
      expect(info.estimate).toBe(NORMS[info.table].estimate);
      // The mapped table gives the same percentile as the scoring function.
      const row = findNorm(info.table, who.sex, who.age);
      const raw = row[2];
      const value = b.relativeToBodyweight ? raw * who.bodyMassKg : raw;
      expect(benchmarkPercentile(b.id, value, who)).toBeCloseTo(
        normPercentile(raw, row, NORMS[info.table].lowerIsBetter),
        6,
      );
    }
  });
});
