import { describe, expect, it } from "vitest";
import { getExercise } from "../catalog/exercises";
import { at, DAY, profile, workout } from "../testing/fixtures";
import type { ExerciseDefinition, WorkoutExercise } from "../types";
import { kgToLb, lbToKg } from "../units";
import { answerReserve, asksForReserve, isFindingWeight, reserveKnown, reserveMessage, RESERVE_ANSWERS } from "./calibration";
import { exerciseHistory } from "./e1rm";
import { correctedLoadKg, MAX_CORRECTION, recommendSets, stillFinding } from "./progression";

const def = (id: string): ExerciseDefinition => getExercise(id)!;
const NOW = at(2026, 3, 2);

/** A prescribed exercise: `kg` for every working set, the first `done` of them completed at target. */
function prescribed(id: string, kg: number, n: number, over: { reps?: number; rir?: number; done?: number; progression?: WorkoutExercise["progression"] } = {}): WorkoutExercise {
  const { reps = 7, rir = 3, done = 1, progression = "double" } = over;
  return {
    id: "e1",
    exerciseId: id,
    target: { sets: n, repMin: reps, repMax: reps + 3, restS: 120 },
    role: "main",
    progression,
    sets: [
      { id: "w1", kind: "warmup", massKg: kg / 2, reps: 5, completedAt: NOW },
      ...Array.from({ length: n }, (_, i) => ({
        id: `s${i + 1}`,
        kind: "working" as const,
        massKg: progression === "top_set" && i > 0 ? kg * 0.9 : kg,
        reps,
        targetReps: reps,
        targetRir: rir,
        completedAt: i < done ? NOW + i : null,
      })),
    ],
  };
}
const loads = (e: WorkoutExercise) => e.sets.filter((s) => s.kind === "working").map((s) => s.massKg);

describe("correctedLoadKg", () => {
  it("follows the reps the lifter had left, up and down", () => {
    expect(correctedLoadKg({ massKg: 100, reps: 7 }, 5, { reps: 7, rir: 3 })).toBeCloseTo(105, 1);
    expect(correctedLoadKg({ massKg: 100, reps: 7 }, 0, { reps: 7, rir: 3 })).toBeCloseTo(92.5, 1);
    expect(correctedLoadKg({ massKg: 100, reps: 7 }, 3, { reps: 7, rir: 3 })).toBeCloseTo(100, 6);
  });
  it("never adds more than 25% at once", () => {
    expect(correctedLoadKg({ massKg: 100, reps: 20 }, 10, { reps: 5, rir: 1 })).toBe(100 * (1 + MAX_CORRECTION));
  });
});

describe("answerReserve", () => {
  const bench = def("bench_press");
  it("far too light: records the answer and raises every set to come, to real plates", () => {
    const e = prescribed("bench_press", lbToKg(105), 4);
    const o = answerReserve(e, "s1", 8, { def: bench, unit: "lb" });
    expect(o.result).toBe("up");
    expect(o.exercise.sets.find((s) => s.id === "s1")!.rir).toBe(8);
    const lb = loads(o.exercise).map((kg) => Math.round(kgToLb(kg)));
    expect(lb[0]).toBe(105); // what was lifted is history
    expect(new Set(lb.slice(1))).toEqual(new Set([115]));
    expect(o.exercise.sets[0]!.massKg).toBe(e.sets[0]!.massKg);
    // No effort is claimed for the exercise as a whole: only the set was rated.
    expect(o.exercise.rir).toBeUndefined();
  });
  it("nothing left at an easy target: lighter", () => {
    const o = answerReserve(prescribed("bench_press", 60, 3), "s1", 0, { def: bench });
    expect(o.result).toBe("down");
    expect(o.massKg).toBe(55);
  });
  it("on target: nothing changes", () => {
    const e = prescribed("bench_press", 60, 3);
    const o = answerReserve(e, "s1", 2, { def: bench });
    expect(o.result).toBe("settled");
    expect(loads(o.exercise)).toEqual(loads(e));
  });
  it("a set that could not be done at all comes down by a quarter", () => {
    const e = prescribed("bench_press", 60, 3);
    e.sets[1]!.reps = 0;
    const o = answerReserve(e, "s1", 0, { def: bench });
    expect(o.massKg).toBeLessThanOrEqual(45);
    expect(o.massKg).toBeGreaterThanOrEqual(42.5);
  });
  it("holds when the next plate is further away than the correction", () => {
    // 2 kg dumbbell steps: 5 left at 8 kg asks for 8.4.
    const o = answerReserve(prescribed("lateral_raise", 8, 3), "s1", 5, { def: def("lateral_raise") });
    expect(o.result).toBe("held");
    expect(o.massKg).toBe(8);
  });
  it("never goes below the empty bar", () => {
    const o = answerReserve(prescribed("bench_press", 20, 3), "s1", 0, { def: bench });
    expect(o.result).toBe("held");
    expect(loads(o.exercise)).toEqual([20, 20, 20]);
  });
  it("top set: the back-offs follow the corrected top set at 90%", () => {
    const o = answerReserve(prescribed("back_squat", 100, 3, { reps: 5, progression: "top_set" }), "s1", 8, { def: def("back_squat") });
    expect(o.result).toBe("up");
    // 100 × (1 + 13/30) / (1 + 8/30) = 113 → × 0.9
    expect(loads(o.exercise)).toEqual([100, 100, 100]);
  });
  it("last set: only records", () => {
    const e = prescribed("bench_press", 60, 2, { done: 2 });
    const o = answerReserve(e, "s2", 10, { def: bench });
    expect(o.result).toBe("last");
    expect(loads(o.exercise)).toEqual([60, 60]);
    expect(o.exercise.sets.find((s) => s.id === "s2")!.rir).toBe(10);
  });
  it("leaves sets already done alone and ignores an unknown set", () => {
    const e = prescribed("bench_press", 60, 3, { done: 2 });
    expect(loads(answerReserve(e, "s2", 8, { def: bench }).exercise).slice(0, 2)).toEqual([60, 60]);
    expect(answerReserve(e, "nope", 8, { def: bench }).exercise).toBe(e);
  });
});

describe("asksForReserve", () => {
  it("asks once per load, and again after the load changes", () => {
    const e = prescribed("bench_press", 60, 4);
    expect(asksForReserve(e, "s1")).toBe(true);
    const complete = (x: WorkoutExercise, id: string) => ({ ...x, sets: x.sets.map((s) => (s.id === id ? { ...s, completedAt: NOW } : s)) });
    const settled = complete(answerReserve(e, "s1", 2, { def: def("bench_press") }).exercise, "s2");
    expect(asksForReserve(settled, "s2")).toBe(false);
    const raised = complete(answerReserve(e, "s1", 8, { def: def("bench_press") }).exercise, "s2");
    expect(asksForReserve(raised, "s2")).toBe(true);
  });
  it("not for warm-ups, unfinished sets, or an exercise already rated", () => {
    const e = prescribed("bench_press", 60, 3);
    expect(asksForReserve(e, "w1")).toBe(false);
    expect(asksForReserve(e, "s2")).toBe(false);
    expect(asksForReserve({ ...e, rir: 2 }, "s1")).toBe(false);
  });
  it("top set: asked about the top set only", () => {
    const e = prescribed("back_squat", 100, 3, { progression: "top_set", done: 2 });
    expect(asksForReserve(e, "s1")).toBe(true);
    const o = answerReserve(e, "s1", 8, { def: def("back_squat") });
    expect(asksForReserve(o.exercise, "s2")).toBe(false);
  });
  it("per-set effort answers it, except 3+", () => {
    expect(reserveKnown({ reps: 7, rir: 1 })).toBe(1);
    expect(reserveKnown({ reps: 7, rir: 3 })).toBeNull();
    expect(reserveKnown({ reps: 7 })).toBeNull();
    expect(reserveKnown({ reps: 0 })).toBe(0);
  });
});

describe("isFindingWeight", () => {
  const now = workout(NOW, []);
  const main = { exerciseId: "bench_press", role: "main" as const };
  const ctx = { workouts: [] as ReturnType<typeof workout>[], workout: now, def: def("bench_press") };
  const past = (rir: number | null, over = {}) => workout(NOW - 7 * DAY, [{ id: "bench_press", sets: [[60, 8], [60, 8]], rir }], over);
  it("a new lift, one never rated, and one last rated too easy", () => {
    expect(isFindingWeight(main, ctx)).toBe(true);
    expect(isFindingWeight(main, { ...ctx, workouts: [past(null)] })).toBe(true);
    expect(isFindingWeight(main, { ...ctx, workouts: [past(3)] })).toBe(true);
    expect(isFindingWeight(main, { ...ctx, workouts: [past(2)] })).toBe(false);
  });
  it("ignores this workout and deloads", () => {
    expect(isFindingWeight(main, { ...ctx, workouts: [past(2), { ...now, exercises: past(3).exercises }] })).toBe(false);
    expect(isFindingWeight(main, { ...ctx, workouts: [workout(NOW - 14 * DAY, [{ id: "bench_press", sets: [[60, 8]], rir: 2 }]), past(3, { isDeload: true })] })).toBe(false);
  });
  it("not when light on purpose, typed in afterwards, or without a working load", () => {
    expect(isFindingWeight(main, { ...ctx, workout: { ...now, isDeload: true } })).toBe(false);
    expect(isFindingWeight(main, { ...ctx, workout: { ...now, createdAt: NOW + DAY } })).toBe(false);
    expect(isFindingWeight({ ...main, role: "power" }, ctx)).toBe(false);
    expect(isFindingWeight({ exerciseId: "pull_up", role: "main" }, { ...ctx, def: def("pull_up") })).toBe(false);
    expect(isFindingWeight(main, { ...ctx, def: undefined })).toBe(false);
  });
  it("stillFinding needs an answer of 2 or less to stop", () => {
    expect(stillFinding([])).toBe(true);
    expect(stillFinding([{ rir: 2 }, { rir: null }])).toBe(false);
    expect(stillFinding([{ rir: 2 }, { rir: 5 }])).toBe(true);
  });
});

describe("the next session starts from the answer", () => {
  const target = { repMin: 7, repMax: 10 };
  const next = (sets: Array<[number, number, number?]>, over = {}) =>
    recommendSets(def("bench_press"), { workouts: [workout(NOW - 3 * DAY, [{ id: "bench_press", sets, target }])], profile: profile(), bodyMassKg: 84, asOf: NOW, target, sets: 3, role: "main", ...over });
  it("still far too light after the last set: re-based, past the usual 10% step", () => {
    const r = next([[50, 7, 10], [60, 7, 10], [70, 7, 8]]);
    expect(r.massKg).toBe(80); // 70 × (1 + 15/30) / (1 + 9/30) = 80.8
    expect(r.brief).toBe("About 8 left last time → 80 kg");
    expect(r.rationale).toMatch(/too light/);
  });
  it("found on the way up: starts at the weight it ended on, not from the lighter sets", () => {
    const r = next([[50, 7, 8], [57.5, 7, 5], [60, 7, 2], [60, 7]]);
    expect(r.massKg).toBe(60);
  });
  it("found on the way down: starts at the lighter weight", () => {
    const r = next([[60, 7, 0], [55, 7, 2], [55, 7]]);
    expect(r.massKg).toBe(55);
    const h = exerciseHistory([workout(NOW, [{ id: "bench_press", sets: [[60, 7, 0], [55, 7, 2], [55, 7]] }])], "bench_press", { asOf: NOW + DAY });
    expect(h[0]!.eased).toEqual({ massKg: 55, reps: [7, 7], rirs: [2, null] });
  });
  it("a drop set after a heavy top set that had reps left changes nothing", () => {
    expect(next([[60, 7, 2], [60, 7, 2], [45, 10, 1]]).massKg).toBe(60);
  });
  it("a month-old answer is stale", () => {
    const old = [workout(NOW - 40 * DAY, [{ id: "bench_press", sets: [[70, 7, 8]], target }])];
    expect(recommendSets(def("bench_press"), { workouts: old, profile: profile(), bodyMassKg: 84, asOf: NOW, target, sets: 3, role: "main" }).brief).not.toMatch(/left last time/);
  });
});

describe("words", () => {
  it("one short line per outcome", () => {
    const say = (result: Parameters<typeof reserveMessage>[0]["result"], perHand = false) => reserveMessage({ result, massKg: 60 }, { unit: "kg", perHand });
    expect(say("up")).toBe("Too light — next set 60 kg");
    expect(say("down", true)).toBe("A bit heavy — next set 60 kg / hand");
    expect(say("settled")).toBe("Right weight — stay at 60 kg");
    expect(say("held")).toBe("Stay at 60 kg for now");
    expect(say("last")).toBeNull();
  });
  it("answers fit what a set can store", () => {
    expect(RESERVE_ANSWERS.map((a) => a.rir)).toEqual([0, 2, 5, 8, 10]);
  });
});
