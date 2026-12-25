import { describe, expect, it } from "vitest";
import { CREDO_TEN, getBenchmark } from "../catalog/benchmarks";
import type { BenchmarkId, Sex } from "../types";
import { kgToLb } from "../units";
import {
  FITNESS_TEST_GYM,
  FITNESS_TEST_HOME,
  ageGroupLabel,
  decodeSharedResults,
  encodeSharedResults,
  fitnessTestResult,
  massUnitForLocale,
  rankResults,
} from "./fitness-test";
import { benchmarkPercentile } from "./norms";

const who = { sex: "male" as const, age: 42, bodyMassKg: 84 };

describe("the tests asked for", () => {
  it("is the Credo Ten, split into home and gym with no overlap", () => {
    expect(FITNESS_TEST_HOME).toHaveLength(4);
    expect([...FITNESS_TEST_HOME, ...FITNESS_TEST_GYM].sort()).toEqual(CREDO_TEN.map((b) => b.id).sort());
    // Nothing at home needs a bodyweight.
    for (const id of FITNESS_TEST_HOME) expect(getBenchmark(id).relativeToBodyweight).toBe(false);
  });
});

describe("ageGroupLabel", () => {
  it("names the bracket the norms use", () => {
    expect(ageGroupLabel(18)).toBe("18–29");
    expect(ageGroupLabel(49)).toBe("40–49");
    expect(ageGroupLabel(60)).toBe("60+");
    expect(ageGroupLabel(95)).toBe("60+");
  });
});

describe("massUnitForLocale", () => {
  it("uses pounds in the US and for bare English, kilograms elsewhere", () => {
    expect(massUnitForLocale("en-US")).toBe("lb");
    expect(massUnitForLocale("en")).toBe("lb");
    expect(massUnitForLocale("en-GB")).toBe("kg");
    expect(massUnitForLocale("de")).toBe("kg");
    expect(massUnitForLocale(undefined)).toBe("kg");
  });
});

describe("fitnessTestResult", () => {
  it("gives the app's percentile and the number that reaches the next band", () => {
    // Men 40–49, push-ups: 7, 11, 15, 22, 28, 32.
    expect(fitnessTestResult("push_ups", 15, who, "kg")).toEqual({
      id: "push_ups",
      value: 15,
      percentile: 50,
      next: { percentile: 75, value: 22 },
    });
    expect(fitnessTestResult("push_ups", 18, who, "kg")!.percentile).toBe(
      Math.round(benchmarkPercentile("push_ups", 18, who)!),
    );
  });

  it("goes down for a time to beat, in whole seconds", () => {
    // Men 40–49, 1000 m: 320, 282, 248, 227, 211, 203.
    const r = fitnessTestResult("row_1000m", 260, who, "kg")!;
    expect(r.next).toEqual({ percentile: 50, value: 248 });
  });

  it("scales loads and watts by bodyweight, rounded up in the unit shown", () => {
    // 1.1 × 84 kg = 92.4 kg reaches the 75th: 93 kg, or 204 lb (203.7).
    expect(fitnessTestResult("bench_press", 80, who, "kg")!.next).toEqual({ percentile: 75, value: 93 });
    expect(kgToLb(fitnessTestResult("bench_press", 80, who, "lb")!.next!.value)).toBeCloseTo(204, 6);
    // 2.0 W/kg × 84 kg.
    expect(fitnessTestResult("norwegian_4x4", 150, who, "kg")!.next).toEqual({ percentile: 50, value: 168 });
  });

  it("has a next band that is always harder and always gets there, for every test", () => {
    for (const { id, lowerIsBetter } of CREDO_TEN) {
      for (const sex of ["female", "male"] as Sex[]) {
        for (const age of [22, 35, 44, 58, 71]) {
          for (const unit of ["kg", "lb"] as const) {
            const p = { sex, age, bodyMassKg: 70 };
            // Start easy and follow each target up to the top band.
            let value = lowerIsBetter ? 500 : 1;
            for (let i = 0; i < 7; i++) {
              const r = fitnessTestResult(id, value, p, unit)!;
              if (!r.next) break;
              if (lowerIsBetter) expect(r.next.value, id).toBeLessThan(value);
              else expect(r.next.value, id).toBeGreaterThan(value);
              expect(benchmarkPercentile(id, r.next.value, p)!, id).toBeGreaterThanOrEqual(r.next.percentile - 1e-6);
              value = r.next.value;
            }
            expect(fitnessTestResult(id, value, p, unit)!.next, `${id} ${sex} ${age}`).toBeNull();
          }
        }
      }
    }
  });

  it("never sends a result to the percentile it already shows", () => {
    // 21.99 reps is 74.96, shown as the 75th.
    const r = fitnessTestResult("push_ups", 21.99, who, "kg")!;
    expect(r.percentile).toBe(75);
    expect(r.next?.percentile).toBe(90);
  });

  it("stays between the 1st and 99th", () => {
    expect(fitnessTestResult("push_ups", 500, who, "kg")).toMatchObject({ percentile: 99, next: null });
    expect(fitnessTestResult("dead_hang", 0.1, who, "kg")!.percentile).toBe(1);
  });

  it("does not score a zero, or a loaded test without a bodyweight", () => {
    expect(fitnessTestResult("pull_ups", 0, who, "kg")).toBeNull();
    expect(fitnessTestResult("bench_press", 80, { sex: "male", age: 42 }, "kg")).toBeNull();
    expect(fitnessTestResult("plank", 80, { sex: "male", age: 42 }, "kg")).not.toBeNull();
  });
});

describe("rankResults", () => {
  it("puts the strongest first without touching the input", () => {
    const input = [
      { id: "plank" as const, percentile: 40 },
      { id: "push_ups" as const, percentile: 70 },
      { id: "dead_hang" as const, percentile: 40 },
    ];
    expect(rankResults(input).map((r) => r.id)).toEqual(["push_ups", "plank", "dead_hang"]);
    expect(input[0]!.id).toBe("plank");
  });
});

describe("share link", () => {
  it("carries percentiles only, and reads back", () => {
    const r = fitnessTestResult("push_ups", 18, who, "kg")!;
    const s = encodeSharedResults([r, { id: "norwegian_4x4", percentile: 40 }]);
    expect(s).toBe("r=push_ups.61-norwegian_4x4.40");
    expect(decodeSharedResults(`#${s}`)).toEqual([
      { id: "push_ups", percentile: 61 },
      { id: "norwegian_4x4", percentile: 40 },
    ]);
  });

  it("reads back all ten", () => {
    const all = CREDO_TEN.map((b, i) => ({ id: b.id as BenchmarkId, percentile: 90 + (i % 10) }));
    expect(decodeSharedResults(encodeSharedResults(all))).toEqual(all);
  });

  it("clamps percentiles, drops unknown and repeated tests, and ignores the rest", () => {
    expect(decodeSharedResults("#r=push_ups.999-plank.0")).toEqual([
      { id: "push_ups", percentile: 99 },
      { id: "plank", percentile: 1 },
    ]);
    expect(decodeSharedResults("#r=push_ups.10-push_ups.90-vo2max.50-nope.50-plank.-dead_hang.5x")).toEqual([
      { id: "push_ups", percentile: 10 },
    ]);
    for (const bad of ["", "#", "#pricing", "#r=", "#r=<b>.5", "#r=constructor.5", `#r=${"plank.5-".repeat(200)}`, "#r=plank.1e2", "#r=plank%2E50"]) {
      expect(decodeSharedResults(bad), bad.slice(0, 20)).toEqual([]);
    }
  });
});
