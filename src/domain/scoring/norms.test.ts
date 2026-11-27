import { describe, expect, it } from "vitest";
import { BENCHMARKS } from "../catalog/benchmarks";
import { NORMS, benchmarkPercentile, findNorm, normPercentile, valueAtPercentile, type NormId } from "./norms";

const who = { sex: "male" as const, age: 40, bodyMassKg: 84 };

describe("norm tables", () => {
  it("are complete and monotone across percentiles and (mostly) across age", () => {
    for (const [id, spec] of Object.entries(NORMS) as Array<[NormId, (typeof NORMS)[NormId]]>) {
      for (const sex of ["male", "female"] as const) {
        const t = spec.table[sex];
        expect(t, id).toHaveLength(5);
        for (const row of t) {
          for (let i = 1; i < 6; i++) {
            if (spec.lowerIsBetter) expect(row[i]!, id).toBeLessThan(row[i - 1]!);
            else expect(row[i]!, id).toBeGreaterThan(row[i - 1]!);
          }
        }
        // Medians never improve with age.
        for (let b = 1; b < 5; b++) {
          const prev = t[b - 1]![2];
          const cur = t[b]![2];
          if (spec.lowerIsBetter) expect(cur, id).toBeGreaterThanOrEqual(prev);
          else expect(cur, id).toBeLessThanOrEqual(prev);
        }
      }
    }
  });

  it("marks estimates", () => {
    expect(NORMS.vo2max.estimate).toBe(false);
    expect(NORMS.plank.estimate).toBe(true);
    expect(NORMS.row_1000m.lowerIsBetter).toBe(true);
  });
});

describe("normPercentile", () => {
  it("interpolates higher-is-better values", () => {
    const row = findNorm("push_ups", "male", 40); // 7,11,15,22,28,32
    expect(normPercentile(15, row)).toBeCloseTo(50, 6);
    expect(normPercentile(18.5, row)).toBeCloseTo(62.5, 6);
    expect(normPercentile(0, row)).toBe(0);
    expect(normPercentile(100, row)).toBe(100);
  });

  it("inverts lower-is-better values (row time)", () => {
    const row = findNorm("row_1000m", "male", 40); // 320,282,248,227,211,203
    expect(normPercentile(248, row, true)).toBeCloseTo(50, 6);
    expect(normPercentile(320, row, true)).toBeCloseTo(10, 6);
    expect(normPercentile(203, row, true)).toBeCloseTo(95, 6);
    // Faster is better, monotonically.
    expect(normPercentile(230, row, true)).toBeGreaterThan(normPercentile(240, row, true));
    expect(normPercentile(150, row, true)).toBe(100);
    expect(normPercentile(900, row, true)).toBeLessThan(5);
  });
});

describe("benchmarkPercentile", () => {
  it("covers all 13 benchmarks", () => {
    const values: Record<string, number> = {
      hex_bar_deadlift: 120,
      back_squat: 100,
      bench_press: 80,
      pull_ups: 8,
      push_ups: 20,
      dead_hang: 60,
      farmer_carry: 40,
      plank: 90,
      row_1000m: 240,
      norwegian_4x4: 180,
      vo2max: 40,
      single_leg_balance: 30,
      wall_sit: 60,
    };
    expect(BENCHMARKS).toHaveLength(13);
    for (const b of BENCHMARKS) {
      const p = benchmarkPercentile(b.id, values[b.id]!, who);
      expect(p, b.id).not.toBeNull();
      expect(p!, b.id).toBeGreaterThan(0);
      expect(p!, b.id).toBeLessThanOrEqual(100);
    }
  });

  it("uses the strength standards for lifts and the carry", () => {
    // 1.25 × BW hex bar for a 40-year-old man is exactly p50.
    expect(benchmarkPercentile("hex_bar_deadlift", 105, who)).toBeCloseTo(50, 6);
    // 0.52 × BW per hand farmer carry is p50.
    expect(benchmarkPercentile("farmer_carry", 0.52 * 84, who)).toBeCloseTo(50, 6);
  });

  it("normalises the 4×4 by bodyweight", () => {
    // 2.0 W/kg is the 40–49 male median.
    expect(benchmarkPercentile("norwegian_4x4", 168, who)).toBeCloseTo(50, 6);
  });

  it("returns null when a relative benchmark has no bodyweight", () => {
    expect(benchmarkPercentile("bench_press", 100, { sex: "male", age: 40 })).toBeNull();
    expect(benchmarkPercentile("norwegian_4x4", 200, { sex: "male", age: 40, bodyMassKg: 0 })).toBeNull();
    expect(benchmarkPercentile("plank", 90, { sex: "male", age: 40 })).not.toBeNull();
  });

  it("scores the same result higher for older and female cohorts", () => {
    const young = benchmarkPercentile("vo2max", 40, { sex: "male", age: 25 })!;
    const old = benchmarkPercentile("vo2max", 40, { sex: "male", age: 65 })!;
    const woman = benchmarkPercentile("vo2max", 40, { sex: "female", age: 25 })!;
    expect(old).toBeGreaterThan(young);
    expect(woman).toBeGreaterThan(young);
  });

  it("exposes inverse lookup", () => {
    expect(valueAtPercentile(findNorm("vo2max", "male", 45), 50)).toBe(37.8);
  });
});
