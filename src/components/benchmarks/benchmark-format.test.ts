import { describe, expect, it } from "vitest";
import {
  BENCHMARKS,
  epley,
  estimateFromCooper,
  getBenchmark,
  lbToKg,
  type BenchmarkResult,
} from "@/domain";
import {
  changeSincePrevious,
  formatBenchmarkValue,
  formatChange,
  formatClock,
  inputKind,
  parseClock,
  resultFromInputs,
  resultsFor,
} from "./benchmark-format";

describe("inputKind", () => {
  it("has an input for every benchmark", () => {
    for (const b of BENCHMARKS) expect(inputKind(b.id)).toBeTruthy();
  });
});

describe("clock", () => {
  it("parses m:ss and plain seconds", () => {
    expect(parseClock("3:55")).toBe(235);
    expect(parseClock("235")).toBe(235);
    expect(parseClock("3:55.4")).toBeCloseTo(235.4);
    expect(parseClock("3:75")).toBeNull();
    expect(parseClock("")).toBeNull();
    expect(parseClock("abc")).toBeNull();
  });
  it("formats", () => {
    expect(formatClock(235)).toBe("3:55");
    expect(formatClock(65.4)).toBe("1:05.4");
  });
});

describe("resultFromInputs", () => {
  it("turns a lift into an e1RM in kg", () => {
    const r = resultFromInputs("bench_press", { weight: 225, reps: 5 }, "lb");
    expect(r.ok && r.value).toBeCloseTo(epley(lbToKg(225), 5), 1);
    expect(r.ok && r.detail).toMatchObject({ reps: 5 });
    expect(resultFromInputs("bench_press", { weight: 225 }, "lb")).toMatchObject({ ok: false });
    expect(resultFromInputs("bench_press", { weight: 100, reps: 15 }, "kg")).toMatchObject({
      ok: false,
    });
  });
  it("handles holds, reps, carries, row time, watts and VO₂ max", () => {
    expect(resultFromInputs("dead_hang", { seconds: 62.34 }, "kg")).toMatchObject({
      ok: true,
      value: 62.3,
    });
    expect(resultFromInputs("push_ups", { reps: 31 }, "kg")).toMatchObject({ ok: true, value: 31 });
    expect(resultFromInputs("farmer_carry", { weight: 32 }, "kg")).toMatchObject({
      ok: true,
      value: 32,
    });
    expect(resultFromInputs("row_1000m", { clock: "3:55" }, "kg")).toMatchObject({
      ok: true,
      value: 235,
    });
    expect(resultFromInputs("row_1000m", { clock: "0:55" }, "kg")).toMatchObject({ ok: false });
    expect(resultFromInputs("norwegian_4x4", { watts: 210 }, "kg")).toMatchObject({
      ok: true,
      value: 210,
    });
    expect(resultFromInputs("vo2max", { vo2: 44.2 }, "kg")).toMatchObject({
      ok: true,
      value: 44.2,
    });
    const cooper = resultFromInputs("vo2max", { cooperM: 2600 }, "kg");
    expect(cooper.ok && cooper.value).toBeCloseTo(estimateFromCooper(2600)!, 1);
    expect(resultFromInputs("vo2max", { vo2: 140 }, "kg")).toMatchObject({ ok: false });
  });
});

describe("display", () => {
  it("formats values in the user's units", () => {
    expect(formatBenchmarkValue(getBenchmark("bench_press"), lbToKg(225), "lb")).toBe("225 lb");
    expect(formatBenchmarkValue(getBenchmark("farmer_carry"), 32, "kg")).toBe("32 kg / hand");
    expect(formatBenchmarkValue(getBenchmark("plank"), 125, "kg")).toBe("2:05");
    expect(formatBenchmarkValue(getBenchmark("dead_hang"), 75, "kg")).toBe("75 s");
    expect(formatBenchmarkValue(getBenchmark("row_1000m"), 235, "kg")).toBe("3:55");
  });

  it("computes change since the previous test, respecting lower-is-better", () => {
    const r = (value: number, testedAt: number): BenchmarkResult => ({
      id: String(testedAt),
      createdAt: 0,
      updatedAt: 0,
      deletedAt: null,
      benchmarkId: "row_1000m",
      value,
      testedAt,
      bodyMassKg: 80,
    });
    const sorted = resultsFor([r(240, 1), r(235, 2), { ...r(200, 3), deletedAt: 5 }], "row_1000m");
    expect(sorted.map((x) => x.value)).toEqual([235, 240]);
    expect(changeSincePrevious(sorted, getBenchmark("row_1000m"))).toEqual({
      diff: -5,
      improved: true,
    });
    expect(formatChange("row_1000m", -5, "kg")).toBe("−0:05");
    expect(changeSincePrevious(sorted.slice(0, 1), getBenchmark("row_1000m"))).toBeNull();
  });
});
