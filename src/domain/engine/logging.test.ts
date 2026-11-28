import { describe, expect, it } from "vitest";
import { at, emptyData, profile, setting, uid, workout } from "../testing/fixtures";
import type { Workout, WorkoutExercise, WorkoutSet } from "../types";
import {
  SUPERSET_TRANSITION_S,
  WARMUP_REST_S,
  addSet,
  completeSet,
  emptyWorkout,
  finalizeWorkout,
  firstOpenExercise,
  focusAfterSet,
  insertExercises,
  isExerciseDone,
  makeWorkoutExercise,
  moveExercise,
  moveItem,
  nextSetIndex,
  previousPerformance,
  removeSet,
  setRemainingLoad,
  supersetBlock,
  supersetLabels,
  toProgramExercises,
  uncompleteSet,
  updateSet,
  workingSetsDone,
  workoutProgress,
} from "./logging";

const T = at(2026, 11, 20, 10);

function s(kind: WorkoutSet["kind"], massKg: number, reps: number, done = false): WorkoutSet {
  return { id: uid("s"), kind, massKg, reps, completedAt: done ? T : null };
}

function ex(over: Partial<WorkoutExercise> & { sets: WorkoutSet[] }): WorkoutExercise {
  return { id: uid("we"), exerciseId: "bench_press", target: { sets: over.sets.length, repMin: 6, repMax: 8, restS: 120 }, ...over };
}

function active(exercises: WorkoutExercise[]): Workout {
  return { ...workout(T, []), status: "active", endedAt: null, exercises };
}

describe("moveItem", () => {
  it("moves and clamps", () => {
    expect(moveItem([1, 2, 3, 4], 0, 2)).toEqual([2, 3, 1, 4]);
    expect(moveItem([1, 2, 3, 4], 3, 0)).toEqual([4, 1, 2, 3]);
    expect(moveItem([1, 2, 3], 1, 99)).toEqual([1, 3, 2]);
    expect(moveItem([1, 2, 3], 5, 0)).toEqual([1, 2, 3]);
  });
});

describe("supersets", () => {
  it("labels consecutive groups A1/A2, B1/B2 and ignores lone labels", () => {
    const list = [
      { id: "a", supersetGroup: null },
      { id: "b", supersetGroup: "x" },
      { id: "c", supersetGroup: "x" },
      { id: "d", supersetGroup: "solo" },
      { id: "e", supersetGroup: "y" },
      { id: "f", supersetGroup: "y" },
      { id: "g", supersetGroup: "y" },
    ];
    const labels = supersetLabels(list);
    expect(labels.get("a")).toBeUndefined();
    expect(labels.get("b")).toBe("A1");
    expect(labels.get("c")).toBe("A2");
    expect(labels.get("d")).toBeUndefined();
    expect([labels.get("e"), labels.get("f"), labels.get("g")]).toEqual(["B1", "B2", "B3"]);
    expect(supersetBlock(list, 2)).toEqual([1, 2]);
    expect(supersetBlock(list, 0)).toEqual([0]);
  });
});

describe("progress", () => {
  it("tracks the next set and done-ness", () => {
    const e = ex({ sets: [s("warmup", 40, 5, true), s("working", 60, 8), s("working", 60, 8)] });
    expect(nextSetIndex(e)).toBe(1);
    expect(isExerciseDone(e)).toBe(false);
    expect(workingSetsDone(e)).toBe(false);
    expect(isExerciseDone({ ...e, skipped: true })).toBe(true);
    const p = workoutProgress(active([e, ex({ sets: [], skipped: true })]));
    expect(p).toMatchObject({ completedSets: 1, totalSets: 3, pendingSets: 2, doneExercises: 1, totalExercises: 2 });
  });

  it("finds the first open exercise, wrapping", () => {
    const w = active([ex({ sets: [s("working", 1, 1)] }), ex({ sets: [s("working", 1, 1, true)] }), ex({ sets: [s("working", 1, 1)] })]);
    expect(firstOpenExercise(w, 1)).toBe(2);
    expect(firstOpenExercise(w, 3)).toBe(0);
    expect(firstOpenExercise(active([ex({ sets: [s("working", 1, 1, true)] })]))).toBe(-1);
  });
});

describe("focusAfterSet", () => {
  it("stays on a straight-set exercise, then moves on", () => {
    const a = ex({ sets: [s("working", 60, 8, true), s("working", 60, 8)] });
    const b = ex({ sets: [s("working", 20, 10)], target: { sets: 1, repMin: 10, repMax: 12, restS: 60 } });
    let w = active([a, b]);
    expect(focusAfterSet(w, a.id, a.sets[0]!.id)).toEqual({ exerciseId: a.id, restS: 120, partner: false });
    w = completeSet(w, a.id, a.sets[1]!.id, T);
    expect(focusAfterSet(w, a.id, a.sets[1]!.id)).toEqual({ exerciseId: b.id, restS: 120, partner: false });
    w = completeSet(w, b.id, b.sets[0]!.id, T);
    expect(focusAfterSet(w, b.id, b.sets[0]!.id)).toEqual({ exerciseId: null, restS: 0, partner: false });
  });

  it("rests briefly after warm-ups and honours a default rest", () => {
    const a = ex({ sets: [s("warmup", 40, 5, true), s("working", 60, 8)] });
    const w = active([a]);
    expect(focusAfterSet(w, a.id, a.sets[0]!.id).restS).toBe(WARMUP_REST_S);
    expect(focusAfterSet(w, a.id, a.sets[0]!.id, 30).restS).toBe(30);
  });

  it("alternates superset partners with a short transition, full rest after the round", () => {
    const a1 = ex({ sets: [s("working", 20, 10, true), s("working", 20, 10)], supersetGroup: "g", target: { sets: 2, repMin: 8, repMax: 12, restS: 75 } });
    const a2 = ex({ exerciseId: "db_row", sets: [s("working", 20, 10), s("working", 20, 10)], supersetGroup: "g", target: { sets: 2, repMin: 8, repMax: 12, restS: 75 } });
    const c = ex({ sets: [s("working", 1, 1)] });
    let w = active([a1, a2, c]);
    expect(focusAfterSet(w, a1.id, a1.sets[0]!.id)).toEqual({ exerciseId: a2.id, restS: SUPERSET_TRANSITION_S, partner: true });
    w = completeSet(w, a2.id, a2.sets[0]!.id, T);
    expect(focusAfterSet(w, a2.id, a2.sets[0]!.id)).toEqual({ exerciseId: a1.id, restS: 75, partner: false });
    w = completeSet(w, a1.id, a1.sets[1]!.id, T);
    expect(focusAfterSet(w, a1.id, a1.sets[1]!.id).exerciseId).toBe(a2.id);
    w = completeSet(w, a2.id, a2.sets[1]!.id, T);
    expect(focusAfterSet(w, a2.id, a2.sets[1]!.id)).toEqual({ exerciseId: c.id, restS: 75, partner: false });
  });

  it("stays on the partner left with sets", () => {
    const a1 = ex({ sets: [s("working", 20, 10, true)], supersetGroup: "g" });
    const a2 = ex({ sets: [s("working", 20, 10, true), s("working", 20, 10)], supersetGroup: "g" });
    const w = active([a1, a2]);
    expect(focusAfterSet(w, a2.id, a2.sets[0]!.id)).toEqual({ exerciseId: a2.id, restS: 120, partner: false });
  });
});

describe("edits", () => {
  it("cascades a changed load to later unchecked working sets only", () => {
    const e = ex({ sets: [s("warmup", 40, 5), s("working", 60, 8, true), s("working", 60, 8), s("working", 60, 8)] });
    let w = active([e]);
    w = updateSet(w, e.id, e.sets[2]!.id, { massKg: 65 }, { cascade: true });
    expect(w.exercises[0]!.sets.map((x) => x.massKg)).toEqual([40, 60, 65, 65]);
    // A warm-up edit never cascades into working sets.
    w = updateSet(w, e.id, e.sets[0]!.id, { massKg: 45 }, { cascade: true });
    expect(w.exercises[0]!.sets.map((x) => x.massKg)).toEqual([45, 60, 65, 65]);
    w = setRemainingLoad(w, e.id, 55);
    expect(w.exercises[0]!.sets.map((x) => x.massKg)).toEqual([45, 60, 55, 55]);
  });

  it("carries a load only to later sets that had the same load (back-offs keep theirs)", () => {
    const e = ex({ sets: [s("working", 100, 5), s("working", 90, 8), s("working", 90, 8)] });
    let w = active([e]);
    w = updateSet(w, e.id, e.sets[0]!.id, { massKg: 105 }, { cascade: true });
    expect(w.exercises[0]!.sets.map((x) => x.massKg)).toEqual([105, 90, 90]);
    w = updateSet(w, e.id, e.sets[1]!.id, { massKg: 92.5 }, { cascade: true });
    expect(w.exercises[0]!.sets.map((x) => x.massKg)).toEqual([105, 92.5, 92.5]);
  });

  it("never carries reps over a later set's own target, and carries them between untargeted sets", () => {
    const ramp = ex({ sets: [12, 11, 10].map((r) => ({ ...s("working", 50, r), targetReps: r })) });
    let w = active([ramp]);
    w = updateSet(w, ramp.id, ramp.sets[0]!.id, { reps: 13 }, { cascade: true });
    expect(w.exercises[0]!.sets.map((x) => x.reps)).toEqual([13, 11, 10]);
    const free = ex({ sets: [s("working", 50, 8), s("working", 50, 8), s("working", 50, 6)] });
    w = active([free]);
    w = updateSet(w, free.id, free.sets[0]!.id, { reps: 10 }, { cascade: true });
    expect(w.exercises[0]!.sets.map((x) => x.reps)).toEqual([10, 10, 6]);
  });

  it("completes, un-completes, adds and removes sets", () => {
    const e = ex({ sets: [s("working", 60, 8)] });
    let w = active([e]);
    w = completeSet(w, e.id, e.sets[0]!.id, T + 5, { reps: 7 });
    expect(w.exercises[0]!.sets[0]).toMatchObject({ reps: 7, completedAt: T + 5 });
    w = uncompleteSet(w, e.id, e.sets[0]!.id);
    expect(w.exercises[0]!.sets[0]!.completedAt).toBeNull();
    w = addSet(w, e.id, () => "new");
    expect(w.exercises[0]!.sets[1]).toMatchObject({ id: "new", kind: "working", massKg: 60, reps: 7, completedAt: null });
    w = removeSet(w, e.id, "new");
    expect(w.exercises[0]!.sets).toHaveLength(1);
  });

  it("adds a timed set without reps", () => {
    const e = ex({ exerciseId: "plank", sets: [{ id: "p", kind: "working", massKg: 0, durationS: 45, completedAt: null }] });
    const w = addSet(active([e]), e.id, () => "n");
    expect(w.exercises[0]!.sets[1]).toMatchObject({ durationS: 45 });
    expect(w.exercises[0]!.sets[1]!.reps).toBeUndefined();
  });

  it("moves exercises and breaks a superset the move separates", () => {
    const a = ex({ sets: [], supersetGroup: "g" });
    const b = ex({ sets: [], supersetGroup: "g" });
    const c = ex({ sets: [] });
    const w = moveExercise(active([a, b, c]), 0, 2);
    expect(w.exercises.map((e) => e.id)).toEqual([b.id, c.id, a.id]);
    expect(w.exercises[2]!.supersetGroup).toBeNull();
    expect(insertExercises(active([a, c]), [b], 0).exercises.map((e) => e.id)).toEqual([a.id, b.id, c.id]);
  });
});

describe("building", () => {
  it("makes a hand-added exercise with a target, load and favourite rationale", () => {
    const data = emptyData({ profile: profile({ units: { mass: "lb", distance: "mi" } }), exerciseSettings: [setting("goblet_squat", { favorite: true })] });
    let n = 0;
    const we = makeWorkoutExercise(data, "goblet_squat", { now: T, newId: () => `id${++n}` });
    expect(we.sets.length).toBeGreaterThan(0);
    expect(we.sets.every((x) => x.kind === "working" && x.reps === we.target.repMin)).toBe(true);
    expect(we.rationale).toContain("Because it's a favourite");
    expect(we.recommendedKg).toBeGreaterThan(0);
  });

  it("uses seconds for timed exercises", () => {
    const we = makeWorkoutExercise(emptyData({ profile: profile() }), "plank", { now: T, newId: () => uid() });
    expect(we.sets[0]!.durationS).toBe(we.target.repMin);
  });

  it("starts an empty workout and round-trips the prescription", () => {
    const w = emptyWorkout(emptyData({ profile: profile() }), { now: T, newId: () => "w1" });
    expect(w).toMatchObject({ id: "w1", status: "active", exercises: [], startedAt: T });
    const e = ex({ sets: [s("working", 1, 1)], supersetGroup: "a", notes: "slow" });
    expect(toProgramExercises([e])[0]).toMatchObject({ exerciseId: "bench_press", sets: 1, repMin: 6, repMax: 8, restS: 120, supersetGroup: "a", notes: "slow" });
  });
});

describe("history and finishing", () => {
  it("finds the previous completed session, excluding the current one", () => {
    const w1 = workout(T - 7 * 86_400_000, [{ id: "bench_press", sets: [[60, 8], [60, 7]] }]);
    const w2 = workout(T - 2 * 86_400_000, [{ id: "bench_press", sets: [[62.5, 8]] }]);
    const cur = { ...workout(T, [{ id: "bench_press", sets: [[65, 8]] }]), status: "active" as const };
    expect(previousPerformance([w1, w2, cur], "bench_press", cur.id)?.workoutId).toBe(w2.id);
    expect(previousPerformance([w1], "bench_press")?.sets.map((x) => x.reps)).toEqual([8, 7]);
    expect(previousPerformance([w1], "deadlift")).toBeNull();
  });

  it("drops unchecked sets and marks empty exercises skipped", () => {
    const a = ex({ sets: [s("working", 60, 8, true), s("working", 60, 8)] });
    const b = ex({ sets: [s("working", 20, 10)] });
    const done = finalizeWorkout(active([a, b]), T + 3600_000);
    expect(done.status).toBe("completed");
    expect(done.endedAt).toBe(T + 3600_000);
    expect(done.exercises[0]!.sets).toHaveLength(1);
    expect(done.exercises[1]).toMatchObject({ sets: [], skipped: true });
  });
});
