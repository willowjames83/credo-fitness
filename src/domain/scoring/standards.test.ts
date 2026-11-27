import { describe, expect, it } from "vitest";
import {
  AGE_BRACKETS,
  STANDARD_LIFTS,
  STRENGTH_STANDARDS,
  ageBracketIndex,
  findStandard,
  isStandardLift,
  liftPercentile,
  standardPercentile,
} from "./standards";

describe("strength standards tables", () => {
  it("has both sexes and all five age brackets for all ten lifts", () => {
    expect(STANDARD_LIFTS).toHaveLength(10);
    for (const lift of STANDARD_LIFTS) {
      for (const sex of ["male", "female"] as const) {
        const t = STRENGTH_STANDARDS[lift][sex];
        expect(t).toHaveLength(5);
        for (const row of t) {
          expect(row).toHaveLength(6);
          for (let i = 1; i < 6; i++) expect(row[i]!).toBeGreaterThanOrEqual(row[i - 1]!);
        }
      }
    }
  });

  it("matches spot values from StrengthStandards.swift verbatim", () => {
    expect(STRENGTH_STANDARDS.bench_press.male[2]).toEqual([0.5, 0.7, 0.9, 1.1, 1.3, 1.5]);
    expect(STRENGTH_STANDARDS.deadlift.female[4]).toEqual([0.3, 0.45, 0.65, 0.85, 1.05, 1.22]);
    expect(STRENGTH_STANDARDS.weighted_pullup.male[0]).toEqual([0.0, 0.1, 0.25, 0.45, 0.65, 0.8]);
    expect(STRENGTH_STANDARDS.trap_bar_deadlift.male[1]).toEqual([0.75, 1.0, 1.35, 1.68, 2.02, 2.28]);
    expect(STRENGTH_STANDARDS.farmer_carry.female[3]).toEqual([0.12, 0.22, 0.32, 0.45, 0.58, 0.68]);
  });

  it("resolves age brackets inclusively", () => {
    expect(AGE_BRACKETS[0]).toEqual([18, 29]);
    expect(ageBracketIndex(29)).toBe(0);
    expect(ageBracketIndex(30)).toBe(1);
    expect(ageBracketIndex(49)).toBe(2);
    expect(ageBracketIndex(60)).toBe(4);
    expect(ageBracketIndex(95)).toBe(4);
    expect(ageBracketIndex(16)).toBe(0);
    expect(isStandardLift("ohp")).toBe(true);
    expect(isStandardLift("plank")).toBe(false);
  });
});

describe("standardPercentile (Swift interpolation)", () => {
  const benchM40 = findStandard("bench_press", "male", 40);

  it("hits the table points exactly", () => {
    expect(standardPercentile(0.5, benchM40)).toBeCloseTo(10, 6);
    expect(standardPercentile(0.9, benchM40)).toBeCloseTo(50, 6);
    expect(standardPercentile(1.3, benchM40)).toBeCloseTo(90, 6);
    expect(standardPercentile(1.5, benchM40)).toBeCloseTo(95, 6);
  });

  it("interpolates between points like the Swift code", () => {
    // 1.0 is halfway between p50 (0.90) and p75 (1.10) → 62.5.
    expect(standardPercentile(1.0, benchM40)).toBeCloseTo(62.5, 6);
    // 1.05 → 68.75; the Swift app rounded this to 69.
    expect(Math.round(standardPercentile(1.05, benchM40))).toBe(69);
    // Between 0 and p10: 0.25 → 5.
    expect(standardPercentile(0.25, benchM40)).toBeCloseTo(5, 6);
    // Between p95 and the extrapolated p100 (1.5 × 1.15 = 1.725): 1.6125 → 97.5.
    expect(standardPercentile(1.6125, benchM40)).toBeCloseTo(97.5, 6);
  });

  it("clamps at 0 and 100", () => {
    expect(standardPercentile(0, benchM40)).toBe(0);
    expect(standardPercentile(-1, benchM40)).toBe(0);
    expect(standardPercentile(1.725, benchM40)).toBe(100);
    expect(standardPercentile(3, benchM40)).toBe(100);
  });

  it("handles tables with several zero points (weighted pull-up, women 50–59)", () => {
    const row = findStandard("weighted_pullup", "female", 55); // 0,0,0,0.10,0.20,0.28
    expect(standardPercentile(0, row)).toBe(0);
    expect(standardPercentile(0.05, row)).toBeCloseTo(62.5, 6);
    expect(standardPercentile(0.1, row)).toBeCloseTo(75, 6);
  });

  it("is monotone in the ratio", () => {
    let prev = -1;
    for (let r = 0; r <= 2.5; r += 0.01) {
      const p = standardPercentile(r, benchM40);
      expect(p).toBeGreaterThanOrEqual(prev);
      prev = p;
    }
  });

  it("places a 40-year-old 84 kg intermediate male benching 100 kg plausibly", () => {
    // 100 / 84 = 1.19 → between p75 (1.10) and p90 (1.30).
    const p = liftPercentile("bench_press", 100, 84, "male", 40);
    expect(p).toBeGreaterThan(75);
    expect(p).toBeLessThan(85);
    expect(liftPercentile("bench_press", 100, 0, "male", 40)).toBe(0);
  });
});
