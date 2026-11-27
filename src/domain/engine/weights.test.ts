import { describe, expect, it } from "vitest";
import { getExercise } from "../catalog/exercises";
import { at, benchmark, profile, workout } from "../testing/fixtures";
import type { ExerciseDefinition } from "../types";
import { displayMassValue, lbToKg } from "../units";
import {
  REP_RANGES,
  ageRepFloor,
  autoregulateExercise,
  repRangeFor,
  GOAL_SCHEMES,
  ageFactor,
  autoregulate,
  goalRepRange,
  loadStepKg,
  recommendedLoad,
  sexFactor,
  targetIntensity,
  warmupSets,
  type LoadContext,
} from "./weights";

const ex = (id: string): ExerciseDefinition => {
  const e = getExercise(id);
  if (!e) throw new Error(id);
  return e;
};
const NOW = at(2026, 3, 1);
const target68 = { repMin: 6, repMax: 8 };

function ctx(over: Partial<LoadContext> = {}): LoadContext {
  return { workouts: [], profile: profile(), bodyMassKg: 84, asOf: NOW, ...over };
}

describe("goal schemes", () => {
  it("map goals to PRD rep ranges and intensities", () => {
    expect(goalRepRange("increase_strength", ex("back_squat"))).toEqual({ repMin: 3, repMax: 6 });
    expect(goalRepRange("build_muscle", ex("lateral_raise"))).toEqual({ repMin: 10, repMax: 15 });
    expect(goalRepRange("longevity", ex("bench_press"))).toEqual({ repMin: 6, repMax: 10 });
    // Timed, carry and core work keep their own targets.
    expect(goalRepRange("increase_strength", ex("plank"))).toEqual({ repMin: 30, repMax: 60 });
    expect(goalRepRange("build_muscle", ex("farmer_carry"))).toEqual({ repMin: 40, repMax: 40 });
    for (const g of Object.values(GOAL_SCHEMES)) expect(g.intensity[0]).toBeLessThan(g.intensity[1]);
  });

  it("derives intensity from reps, clamped to the goal band", () => {
    expect(targetIntensity("build_muscle", 12)).toBeCloseTo(0.698, 3);
    expect(targetIntensity("increase_strength", 6)).toBeCloseTo(0.811, 3);
    expect(targetIntensity("get_lean", 15)).toBe(0.65);
    expect(targetIntensity("increase_strength", 15)).toBe(0.8);
  });

  it("scales by sex and age", () => {
    expect(sexFactor("male", ex("bench_press"))).toBe(1);
    expect(sexFactor("female", ex("bench_press"))).toBe(0.6);
    expect(sexFactor("female", ex("back_squat"))).toBe(0.75);
    expect(ageFactor(35)).toBe(1);
    expect(ageFactor(45)).toBe(0.95);
    expect(ageFactor(70)).toBe(0.7);
  });
});

describe("recommendedLoad — history", () => {
  const last = (rir: number | null, reps: number[] = [8, 8, 8], kg = 80, when = at(2026, 2, 26)) =>
    workout(when, [{ id: "bench_press", sets: reps.map((r) => [kg, r] as [number, number]), rir, target: target68 }]);

  it("holds at RIR 0", () => {
    const r = recommendedLoad(ex("bench_press"), ctx({ workouts: [last(0)], target: target68 }));
    expect(r.massKg).toBe(80);
    expect(r.source).toBe("history");
    expect(r.rationale).toContain("(0 in reserve)");
  });

  it("adds 2.5% at RIR 1–2, rounded to plates", () => {
    const r = recommendedLoad(ex("bench_press"), ctx({ workouts: [last(2)], target: target68 }));
    expect(r.massKg).toBe(82.5);
  });

  it("adds 5% at RIR 3+", () => {
    const r = recommendedLoad(ex("bench_press"), ctx({ workouts: [last(3)], target: target68 }));
    expect(r.massKg).toBe(85);
  });

  it("always moves at least one increment when progressing", () => {
    // 2.5% of 40 kg = 1 kg, which rounds back to 40 → bumped to 42.5.
    const r = recommendedLoad(ex("bench_press"), ctx({ workouts: [last(1, [8, 8, 8], 40)], target: target68 }));
    expect(r.massKg).toBe(42.5);
  });

  it("rounds to lb plates for lb users", () => {
    const kg = lbToKg(185);
    const r = recommendedLoad(ex("bench_press"), ctx({ workouts: [last(2, [8, 8, 8], kg)], target: target68, unit: "lb" }));
    expect(displayMassValue(r.massKg, "lb")).toBe(190);
    expect(r.rationale).toContain("185 lb");
  });

  it("cuts 10% after missing the floor by 2+ and holds after a near miss", () => {
    const cut = recommendedLoad(ex("bench_press"), ctx({ workouts: [last(0, [6, 5, 4])], target: target68 }));
    expect(cut.massKg).toBe(72.5);
    expect(cut.rationale).toContain("−10%");
    const hold = recommendedLoad(ex("bench_press"), ctx({ workouts: [last(2, [7, 6, 5])], target: target68 }));
    expect(hold.massKg).toBe(80);
  });

  it("without RIR, double progression: top of range → +2.5%, otherwise hold", () => {
    expect(recommendedLoad(ex("bench_press"), ctx({ workouts: [last(null)], target: target68 })).massKg).toBe(82.5);
    expect(recommendedLoad(ex("bench_press"), ctx({ workouts: [last(null, [7, 7, 6])], target: target68 })).massKg).toBe(80);
  });

  // Changed with PROGRAMMING.md §3.4: e1RMs credit reps in reserve, and re-based loads are the
  // Epley load for the target reps + 2 in reserve (owner rule), not a fixed % band.
  it("re-bases from the RIR-aware e1RM with a detraining cut when history is stale", () => {
    const old = last(2, [8, 8, 8], 80, at(2025, 12, 1));
    const r = recommendedLoad(ex("bench_press"), ctx({ workouts: [old], target: target68 }));
    expect(r.source).toBe("e1rm");
    // Session e1RM 80 × (1 + (8 + 2)/30) = 106.7 → load for 6 reps at 2 RIR = 84.2 × 0.9 = 75.8 → 75
    expect(r.massKg).toBe(75);
    expect(r.rationale).toContain("days since");
  });

  it("re-bases when the rep range changes", () => {
    const r = recommendedLoad(ex("bench_press"), ctx({ workouts: [last(2, [5, 5, 5], 90)], target: { repMin: 12, repMax: 15 } }));
    expect(r.source).toBe("e1rm");
    // e1RM 90 × (1 + (5 + 2)/30) = 111 → load for 12 reps at 2 RIR = 75.7 → 75
    expect(r.massKg).toBe(75);
  });
});

describe("recommendedLoad — no history", () => {
  it("starts from an onboarding 1RM so the first set lands at ~2 RIR (never above 80%)", () => {
    const r = recommendedLoad(ex("bench_press"), ctx({ benchmarks: [benchmark("bench_press", 100, at(2026, 1, 1))], target: target68 }));
    expect(r.source).toBe("e1rm");
    // 100 / (1 + (6 + 2)/30) = 78.9 → 77.5
    expect(r.massKg).toBe(77.5);
  });

  it("derives related lifts from onboarding 1RMs", () => {
    const b = [benchmark("bench_press", 100, at(2026, 1, 1)), benchmark("hex_bar_deadlift", 160, at(2026, 1, 1))];
    const incline = recommendedLoad(ex("incline_db_press"), ctx({ benchmarks: b, target: { repMin: 8, repMax: 10 } }));
    expect(incline.source).toBe("derived");
    // 100 × 0.35 = 35, load for 8 reps + 3 in reserve = 25.6 → 24 kg per hand (2 kg steps, rounded down).
    expect(incline.massKg).toBe(24);
    const rdl = recommendedLoad(ex("rdl"), ctx({ benchmarks: b, target: { repMin: 8, repMax: 10 } }));
    // 160 × 0.67 = 107.2, load for 8 reps + 3 in reserve (derived lifts get one more) = 78.4 → 77.5
    expect(rdl.massKg).toBe(77.5);
  });

  it("estimates conservatively from bodyweight", () => {
    // 84 × 0.85 × 1.0 × 1 × 0.95 (age 40) × 0.8 = 54.3 → 52.5
    const r = recommendedLoad(ex("bench_press"), ctx({ target: target68 }));
    expect(r.source).toBe("estimate");
    expect(r.massKg).toBe(52.5);
    // Well under a median 40-year-old's bench 1RM (0.9 × 84 = 75.6) → ~69%.
    expect(r.massKg / 75.6).toBeLessThan(0.75);
  });

  it("scales the estimate by experience and sex", () => {
    const beginner = recommendedLoad(ex("back_squat"), ctx({ profile: profile({ experience: "beginner" }), target: target68 }));
    const advanced = recommendedLoad(ex("back_squat"), ctx({ profile: profile({ experience: "advanced" }), target: target68 }));
    const woman = recommendedLoad(ex("back_squat"), ctx({ profile: profile({ sex: "female" }), bodyMassKg: 65, target: target68 }));
    expect(beginner.massKg).toBeLessThan(advanced.massKg);
    expect(woman.massKg).toBeLessThan(beginner.massKg + 20);
    expect(beginner.massKg).toBeGreaterThanOrEqual(20); // never below the bar
  });

  it("returns bodyweight for unloaded exercises", () => {
    const r = recommendedLoad(ex("pullup"), ctx());
    expect(r.massKg).toBe(0);
    expect(r.source).toBe("bodyweight");
    expect(recommendedLoad(ex("plank"), ctx()).rationale).toContain("30–60 s");
  });

  it("progresses weighted pull-ups from logged added load", () => {
    const w = workout(at(2026, 2, 26), [{ id: "weighted_pullup", sets: [[10, 8], [10, 8]], rir: 3, target: target68 }]);
    expect(recommendedLoad(ex("weighted_pullup"), ctx({ workouts: [w], target: target68 })).massKg).toBe(12.5);
  });
});

describe("autoregulate", () => {
  it("cuts 10% when 2+ reps under the floor", () => {
    const h = autoregulate({ massKg: 100, reps: 4 }, target68, { exercise: ex("back_squat") });
    expect(h.action).toBe("reduce");
    expect(h.suggestedKg).toBe(90);
  });

  it("flags an increase when 2+ over the ceiling", () => {
    expect(autoregulate({ massKg: 100, reps: 10 }, target68).action).toBe("increase_next_session");
  });

  it("holds otherwise", () => {
    expect(autoregulate({ massKg: 100, reps: 5 }, target68).action).toBe("hold");
    expect(autoregulate({ massKg: 100, reps: 9 }, target68).action).toBe("hold");
  });
});

describe("warmupSets", () => {
  it("ramps 50% × 5 and 70% × 3", () => {
    expect(warmupSets(100, ex("back_squat"))).toEqual([
      { massKg: 50, reps: 5 },
      { massKg: 70, reps: 3 },
    ]);
  });

  it("uses the bar as a floor and drops duplicates", () => {
    expect(warmupSets(30, ex("bench_press"))).toEqual([{ massKg: 20, reps: 5 }]);
    expect(warmupSets(20, ex("bench_press"))).toEqual([]);
    expect(warmupSets(0, ex("bench_press"))).toEqual([]);
  });

  it("rounds to lb plates", () => {
    const sets = warmupSets(lbToKg(225), ex("back_squat"), "lb");
    expect(sets.map((s) => displayMassValue(s.massKg, "lb"))).toEqual([115, 160]);
  });

  it("exposes the logger step", () => {
    expect(loadStepKg(ex("bench_press"), "kg")).toBe(2.5);
    expect(displayMassValue(loadStepKg(ex("bench_press"), "lb"), "lb")).toBe(5);
  });
});

describe("preferred rep ranges", () => {
  it("compounds take the preference, accessories one band higher, age floors on top", () => {
    expect(REP_RANGES["7-12"]).toEqual({ compound: [7, 12], accessory: [10, 15] });
    expect(repRangeFor(ex("bench_press"), { repRange: "4-6", role: "main" })).toEqual({ repMin: 4, repMax: 6 });
    expect(repRangeFor(ex("lateral_raise"), { repRange: "4-6", role: "accessory" })).toEqual({ repMin: 8, repMax: 12 });
    expect(repRangeFor(ex("lateral_raise"), { repRange: "8-15", role: "accessory" })).toEqual({ repMin: 12, repMax: 20 });
    expect(repRangeFor(ex("plank"), { repRange: "4-6", role: "core" })).toEqual({ repMin: 30, repMax: 60 });
    expect(repRangeFor(ex("bench_press"), { repRange: "4-6", role: "main", age: 62 })).toEqual({ repMin: 6, repMax: 8 });
    expect(repRangeFor(ex("lateral_raise"), { repRange: "4-6", role: "accessory", age: 52 })).toEqual({ repMin: 8, repMax: 12 });
    expect([45, 55, 65].map((a) => ageRepFloor(a, "main"))).toEqual([0, 5, 6]);
  });
});

describe("in-session autoregulation", () => {
  it("raises the next set when clearly above target at the target RIR", () => {
    const h = autoregulate({ massKg: 100, reps: 10 }, target68, { exercise: ex("back_squat"), targetReps: 7, rir: 2, targetRir: 2 });
    expect(h.action).toBe("increase");
    expect(h.suggestedKg).toBe(102.5);
    const exactlyTwoUnder = autoregulate({ massKg: 100, reps: 5 }, target68, { exercise: ex("back_squat"), targetReps: 7 });
    expect(exactlyTwoUnder).toMatchObject({ action: "reduce", suggestedKg: 95 });
  });

  it("recomputes back-offs from the actual top set", () => {
    const set = (id: string, kg: number, extra = {}) => ({ id, kind: "working" as const, massKg: kg, reps: 5, targetReps: 5, targetRir: 2, ...extra });
    const exercise = {
      id: "x",
      exerciseId: "back_squat",
      progression: "top_set" as const,
      target: { sets: 3, repMin: 4, repMax: 6, restS: 180 },
      sets: [set("t", 140, { reps: 8, rir: 2, completedAt: 1 }), set("b1", 125), set("b2", 125)],
    };
    const r = autoregulateExercise(exercise, "t", { def: ex("back_squat") });
    expect(r.hint.action).toBe("increase");
    expect(r.exercise.sets[1]!.massKg).toBeGreaterThan(125);
    expect(r.exercise.sets[1]!.massKg).toBeLessThanOrEqual(125 * 1.1);
    const worse = autoregulateExercise({ ...exercise, sets: [set("t", 140, { reps: 3, rir: 0, completedAt: 1 }), set("b1", 125), set("b2", 125)] }, "t", { def: ex("back_squat") });
    expect(worse.exercise.sets[1]!.massKg).toBeLessThan(125);
  });
});

describe("scaled warm-ups", () => {
  it("ramp by load relative to bodyweight, one extra from 60", () => {
    expect(warmupSets(30, ex("db_bench_press"), "kg", { bodyMassKg: 84 })).toHaveLength(1); // 60 kg total ≈ 0.7×
    expect(warmupSets(25, ex("bench_press"), "kg", { bodyMassKg: 84 })).toEqual([]); // under 0.4×
    expect(warmupSets(100, ex("back_squat"), "kg", { bodyMassKg: 84 })).toEqual([
      { massKg: 50, reps: 5 },
      { massKg: 75, reps: 3 },
    ]);
    expect(warmupSets(140, ex("deadlift"), "kg", { bodyMassKg: 84 })).toHaveLength(3);
    expect(warmupSets(100, ex("back_squat"), "kg", { bodyMassKg: 84, age: 64 })).toHaveLength(3);
  });
});
