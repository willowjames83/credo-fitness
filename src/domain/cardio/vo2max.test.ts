import { describe, expect, it } from "vitest";
import { DAY, at, benchmark, emptyData, profile } from "../testing/fixtures";
import type { BodyMetric } from "../types";
import { currentVo2max, estimateFromCooper, estimateFromRestingHr, latestVo2max, vo2maxPercentile } from "./vo2max";

const rhr = (day: string, value: number): BodyMetric => ({ id: day, createdAt: 0, updatedAt: 0, day, kind: "resting_hr", value, source: "manual" });

describe("VO₂ max estimators", () => {
  it("uses the Uth resting heart rate ratio", () => {
    expect(estimateFromRestingHr(180, 60)).toBeCloseTo(45.9, 6);
    expect(estimateFromRestingHr(180, 0)).toBeNull();
    expect(estimateFromRestingHr(100, 120)).toBeNull();
  });

  it("uses the Cooper 12-minute formula", () => {
    expect(estimateFromCooper(2400)).toBeCloseTo(42.37, 2);
    expect(estimateFromCooper(400)).toBeNull();
  });

  it("finds the latest measured value", () => {
    const r = [benchmark("vo2max", 40, at(2026, 1, 1)), benchmark("vo2max", 43, at(2026, 2, 1)), benchmark("vo2max", 50, at(2026, 4, 1))];
    expect(latestVo2max(r, at(2026, 3, 1))).toEqual({ value: 43, testedAt: at(2026, 2, 1) });
    expect(latestVo2max([], at(2026, 3, 1))).toBeNull();
  });
});

describe("currentVo2max", () => {
  const asOf = at(2026, 3, 1);

  it("prefers a measured value from the last year", () => {
    const d = emptyData({ profile: profile(), benchmarkResults: [benchmark("vo2max", 44, asOf - 30 * DAY)], bodyMetrics: [rhr("2026-02-25", 55)] });
    expect(currentVo2max(d, asOf)).toMatchObject({ value: 44, source: "benchmark" });
  });

  it("estimates from a recent resting heart rate", () => {
    const d = emptyData({ profile: profile(), bodyMetrics: [rhr("2026-02-25", 60)] });
    const r = currentVo2max(d, asOf)!;
    expect(r.source).toBe("resting_hr");
    expect(r.value).toBeCloseTo(15.3 * (180 / 60), 6);
    expect(currentVo2max(emptyData({ profile: profile(), bodyMetrics: [rhr("2025-12-01", 60)] }), asOf)).toBeNull();
    expect(currentVo2max(emptyData(), asOf)).toBeNull();
  });

  it("scores against age and sex norms", () => {
    expect(vo2maxPercentile(37.8, "male", 45)).toBeCloseTo(50, 6);
    expect(vo2maxPercentile(37.8, "female", 45)).toBeGreaterThan(80);
  });
});
