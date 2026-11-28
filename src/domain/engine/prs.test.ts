import { describe, expect, it } from "vitest";
import { at, benchmark, workout } from "../testing/fixtures";
import { isAccessoryForRecords, personalRecords, prsForWorkout } from "./prs";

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
    // Heavier for fewer reps: a higher e1RM, but no rep record at 16 kg yet (no baseline there).
    const b = workout(at(2026, 1, 8), [{ id: "hammer_curl", sets: [[16, 8]] }]);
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

  it("main and secondary lifts keep estimated-1RM records; the role on the session decides", () => {
    const a = workout(at(2026, 1, 5), [{ id: "hammer_curl", sets: [[14, 10]] }]);
    const b = workout(at(2026, 1, 8), [{ id: "hammer_curl", sets: [[16, 10]] }]);
    b.exercises[0]!.role = "secondary";
    expect(personalRecords([a, b]).map((p) => p.kind ?? "e1rm")).toEqual(["e1rm"]);
    expect(isAccessoryForRecords({ exerciseId: "bench_press" })).toBe(false);
    expect(isAccessoryForRecords({ exerciseId: "hammer_curl" })).toBe(true);
    expect(isAccessoryForRecords({ exerciseId: "bench_press", role: "accessory" })).toBe(true);
  });
});
