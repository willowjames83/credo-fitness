import { describe, expect, it } from "vitest";
import { getExercise } from "../catalog/exercises";
import { liftMeasure, measuredBySet } from "./measure";

const m = (id: string) => liftMeasure(getExercise(id));

describe("liftMeasure", () => {
  it("uses est. 1RM only for loaded compound lifts", () => {
    expect(m("back_squat")).toBe("e1rm");
    expect(m("bench_press")).toBe("e1rm");
    expect(m("trap_bar_deadlift")).toBe("e1rm");
    expect(m("barbell_row")).toBe("e1rm");
    expect(m("goblet_squat")).toBe("e1rm");
  });

  it("measures power work by load", () => {
    expect(m("kettlebell_swing")).toBe("load");
  });

  it("measures isolation work by its best set", () => {
    expect(m("hammer_curl")).toBe("best_set");
    expect(m("db_kickback")).toBe("best_set");
    expect(m("db_calf_raise")).toBe("best_set");
  });

  it("keeps reps, holds and carries", () => {
    expect(m("pullup")).toBe("reps");
    expect(m("plank")).toBe("duration");
    expect(m("farmer_carry")).toBe("distance");
  });

  it("falls back to est. 1RM for an unknown exercise", () => {
    expect(liftMeasure(undefined)).toBe("e1rm");
  });

  it("knows which measures are judged as a set", () => {
    expect(measuredBySet("load")).toBe(true);
    expect(measuredBySet("best_set")).toBe(true);
    expect(measuredBySet("e1rm")).toBe(false);
    expect(measuredBySet("reps")).toBe(false);
  });
});
