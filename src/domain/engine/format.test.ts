import { describe, expect, it } from "vitest";
import { getExercise } from "../catalog/exercises";
import { formatRange, formatTarget, targetUnitFor } from "./format";

describe("target formatting", () => {
  it("never renders a degenerate range", () => {
    expect(formatRange(8, 12)).toBe("8–12");
    expect(formatRange(8, 8)).toBe("8");
    expect(formatRange(12, 8)).toBe("8–12");
    expect(formatTarget({ repMin: 8, repMax: 8 })).toBe("8 reps");
    expect(formatTarget({ repMin: 20, repMax: 20 }, "seconds")).toBe("20 s");
    expect(formatTarget({ repMin: 30, repMax: 40 }, "metres")).toBe("30–40 m");
    expect(formatTarget(1)).toBe("1 rep");
    expect(formatTarget(7.5)).toBe("7.5 reps");
  });

  it("picks the unit from the exercise's tracking", () => {
    expect(targetUnitFor(getExercise("side_plank"))).toBe("seconds");
    expect(targetUnitFor(getExercise("farmer_carry"))).toBe("metres");
    expect(targetUnitFor(getExercise("bench_press"))).toBe("reps");
    expect(targetUnitFor(undefined)).toBe("reps");
  });
});
