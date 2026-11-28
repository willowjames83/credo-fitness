import { describe, expect, it } from "vitest";
import { at, benchmark, workout } from "../testing/fixtures";
import { isAccessoryForRecords, personalRecords, prsForWorkout, recordKind, setRecord } from "./prs";

describe("personalRecords", () => {
  const w1 = workout(at(2026, 1, 5), [{ id: "bench_press", sets: [[80, 5]] }, { id: "back_squat", sets: [[100, 5]] }]);
  const w2 = workout(at(2026, 1, 8), [{ id: "bench_press", sets: [[82.5, 5], [85, 3]] }]);
  const w3 = workout(at(2026, 1, 12), [{ id: "bench_press", sets: [[80, 5]] }, { id: "back_squat", sets: [[105, 5]] }]);

  it("never counts the first session of an exercise", () => {
    expect(personalRecords([w1])).toEqual([]);
  });

  it("records new all-time bests with the previous best", () => {
    const prs = personalRecords([w3, w1, w2]);
    expect(prs).toHaveLength(2);
    const [bench, squat] = prs;
    expect(bench!.exerciseId).toBe("bench_press");
    expect(bench!.workoutId).toBe(w2.id);
    expect(bench!.e1rmKg).toBeCloseTo(96.25, 3); // 82.5 × 7/6
    expect(bench!.previousE1rmKg).toBeCloseTo(93.333, 3);
    expect(bench!.set).toEqual({ massKg: 82.5, reps: 5 });
    expect(squat!.exerciseId).toBe("back_squat");
    expect(squat!.workoutId).toBe(w3.id);
  });

  it("does not count equal or lower results", () => {
    const w4 = workout(at(2026, 1, 15), [{ id: "bench_press", sets: [[82.5, 5]] }]);
    expect(personalRecords([w1, w2, w4]).filter((p) => p.workoutId === w4.id)).toEqual([]);
  });

  it("uses benchmark 1RMs as a baseline", () => {
    const b = benchmark("bench_press", 90, at(2026, 1, 1));
    // 80 × 5 = 93.3 beats the onboarding 90 → PR on the very first logged session.
    const prs = personalRecords([w1], { benchmarks: [b] });
    expect(prs).toHaveLength(1);
    expect(prs[0]!.previousE1rmKg).toBe(90);
    // A higher onboarding 1RM suppresses it.
    expect(personalRecords([w1], { benchmarks: [benchmark("bench_press", 120, at(2026, 1, 1))] })).toEqual([]);
  });

  it("respects asOf and filters by workout", () => {
    expect(personalRecords([w1, w2, w3], { asOf: at(2026, 1, 7) })).toEqual([]);
    expect(prsForWorkout([w1, w2, w3], w3.id).map((p) => p.exerciseId)).toEqual(["back_squat"]);
  });
});

describe("PR honesty", () => {
  it("a higher reported RIR on the same performance is not a PR", () => {
    const a = workout(at(2026, 1, 5), [{ id: "bench_press", sets: [[100, 5, 0]] }]);
    const b = workout(at(2026, 1, 8), [{ id: "bench_press", sets: [[100, 5, 3]] }]);
    expect(personalRecords([a, b])).toEqual([]);
    const c = workout(at(2026, 1, 12), [{ id: "bench_press", sets: [[100, 6, 0]] }]);
    expect(personalRecords([a, b, c]).map((p) => p.workoutId)).toEqual([c.id]);
  });
});

describe("accessory records", () => {
  it("an accessory lift gets rep records, never estimated-1RM records", () => {
    const a = workout(at(2026, 1, 5), [{ id: "hammer_curl", sets: [[14, 10], [14, 9]] }]);
    // Heavier for fewer reps than prescribed (10–12): a higher e1RM, but no record at 16 kg.
    const b = workout(at(2026, 1, 8), [{ id: "hammer_curl", sets: [[16, 8]], target: { repMin: 10, repMax: 12 } }]);
    // More reps at 14 kg than ever: a rep record.
    const c = workout(at(2026, 1, 12), [{ id: "hammer_curl", sets: [[14, 12], [14, 10]] }]);
    const prs = personalRecords([a, b, c]);
    expect(prs).toHaveLength(1);
    expect(prs[0]).toMatchObject({ workoutId: c.id, kind: "reps", previousReps: 10, set: { massKg: 14, reps: 12 } });
  });

  it("the first set at a new, lighter load is a baseline, not a rep record", () => {
    const a = workout(at(2026, 1, 5), [{ id: "hammer_curl", sets: [[16, 8]] }]);
    // Lighter than ever and more reps: true "at this load or heavier", but nothing was beaten.
    const b = workout(at(2026, 1, 8), [{ id: "hammer_curl", sets: [[12, 14]] }]);
    // Back at 12 kg for one more rep: now it is a record.
    const c = workout(at(2026, 1, 12), [{ id: "hammer_curl", sets: [[12, 15]] }]);
    const prs = personalRecords([a, b, c]);
    expect(prs.map((p) => [p.workoutId, p.previousReps])).toEqual([[c.id, 14]]);
  });

  it("the lift decides the measure, not the role a session gave it", () => {
    const a = workout(at(2026, 1, 5), [{ id: "hammer_curl", sets: [[14, 10]] }]);
    const b = workout(at(2026, 1, 8), [{ id: "hammer_curl", sets: [[16, 10]] }]);
    b.exercises[0]!.role = "secondary";
    // A heavier curl for the prescribed reps: a set record (heaviest yet), never an est. 1RM.
    const prs = personalRecords([a, b]);
    expect(prs.map((p) => [p.kind, recordKind(p)])).toEqual([["reps", "load"]]);
    expect(isAccessoryForRecords({ exerciseId: "bench_press" })).toBe(false);
    expect(isAccessoryForRecords({ exerciseId: "hammer_curl" })).toBe(true);
    expect(isAccessoryForRecords({ exerciseId: "kettlebell_swing" })).toBe(true);
  });

  it("a heavier accessory load counts only at the prescribed reps", () => {
    const a = workout(at(2026, 1, 5), [{ id: "hammer_curl", sets: [[14, 12]], target: { repMin: 10, repMax: 12 } }]);
    const b = workout(at(2026, 1, 8), [{ id: "hammer_curl", sets: [[16, 8]], target: { repMin: 10, repMax: 12 } }]);
    expect(personalRecords([a, b])).toEqual([]);
  });
});

describe("power records", () => {
  const swing = (when: number, kg: number, reps: number) =>
    workout(when, [{ id: "kettlebell_swing", sets: [[kg, reps], [kg, reps]], target: { repMin: 10, repMax: 10 } }]);

  it("a heavier load at the prescribed reps is a record; never an est. 1RM", () => {
    const prs = personalRecords([swing(at(2026, 1, 5), 16, 10), swing(at(2026, 1, 12), 20, 10)]);
    expect(prs).toHaveLength(1);
    expect(prs[0]).toMatchObject({ kind: "reps", previousReps: null, set: { massKg: 20, reps: 10 } });
    expect(recordKind(prs[0]!)).toBe("load");
  });

  it("more reps or a short heavier set is not a power record", () => {
    expect(personalRecords([swing(at(2026, 1, 5), 16, 10), swing(at(2026, 1, 12), 16, 15)])).toEqual([]);
    expect(personalRecords([swing(at(2026, 1, 5), 16, 10), swing(at(2026, 1, 12), 24, 6)])).toEqual([]);
  });
});

describe("recordKind", () => {
  it("names e1RM, rep and load records", () => {
    expect(recordKind({})).toBe("e1rm");
    expect(recordKind({ kind: "reps", previousReps: 10 })).toBe("reps");
    expect(recordKind({ kind: "reps", previousReps: null })).toBe("load");
  });
});

describe("setRecord", () => {
  const prior = [{ massKg: 10, reps: 12 }, { massKg: 12, reps: 8 }];
  it("is a baseline without history", () => {
    expect(setRecord("best_set", { massKg: 10, reps: 15 }, [], 10)).toBeNull();
  });
  it("finds rep records and heaviest-yet loads", () => {
    expect(setRecord("best_set", { massKg: 10, reps: 13 }, prior, 10)).toEqual({ previousReps: 12 });
    expect(setRecord("best_set", { massKg: 14, reps: 10 }, prior, 10)).toEqual({ previousReps: null });
    expect(setRecord("best_set", { massKg: 14, reps: 9 }, prior, 10)).toBeNull();
    expect(setRecord("load", { massKg: 10, reps: 13 }, prior, 10)).toBeNull();
  });
});
