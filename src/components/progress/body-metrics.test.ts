import { describe, expect, it } from "vitest";
import { lbToKg, type BodyMetric } from "@/domain";
import { METRICS, dailySeries, entriesOf, formatMetric, validateMetric } from "./body-metrics";

const LB = { mass: "lb" as const, distance: "mi" as const };
const KG = { mass: "kg" as const, distance: "km" as const };
const m = (
  id: string,
  day: string,
  value: number,
  updatedAt: number,
  over: Partial<BodyMetric> = {},
): BodyMetric => ({
  id,
  createdAt: updatedAt,
  updatedAt,
  deletedAt: null,
  day,
  kind: "weight",
  value,
  source: "manual",
  ...over,
});

describe("body metrics", () => {
  it("converts weight and waist to the user's units and back", () => {
    expect(formatMetric(METRICS.weight, lbToKg(180.4), LB)).toBe("180.4");
    expect(METRICS.weight.fromDisplay(180, LB)).toBeCloseTo(lbToKg(180), 6);
    expect(formatMetric(METRICS.waist, 86.36, LB)).toBe("34");
    expect(METRICS.waist.unit(KG)).toBe("cm");
    expect(formatMetric(METRICS.steps, 10432, KG)).toBe("10,432");
  });

  it("orders entries newest first and keeps one point per day for charts", () => {
    const list = [
      m("a", "2026-11-01", 80, 1),
      m("b", "2026-11-03", 79, 2),
      m("c", "2026-11-03", 78.5, 3),
      m("d", "2026-11-02", 70, 4, { deletedAt: 5 }),
      m("e", "2026-11-02", 60, 4, { kind: "steps" }),
    ];
    expect(entriesOf(list, "weight").map((x) => x.id)).toEqual(["c", "b", "a"]);
    expect(dailySeries(list, "weight").map((x) => x.value)).toEqual([80, 78.5]);
  });

  it("validates plausible ranges in display units", () => {
    expect(validateMetric(METRICS.weight, 180, LB)).toBeNull();
    expect(validateMetric(METRICS.weight, 180, KG)).toBeNull();
    expect(validateMetric(METRICS.weight, 900, KG)).toMatch(/looks off/);
    expect(validateMetric(METRICS.resting_hr, null, KG)).toMatch(/resting heart rate/);
  });
});
