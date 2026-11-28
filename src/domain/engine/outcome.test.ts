import { describe, expect, it } from "vitest";
import { ALL_EQUIPMENT } from "../catalog/exercises";
import { getProgramTemplate, instantiateProgram } from "../catalog/programs";
import { DAY, at, emptyData, gym, preferences, profile, uid, workout } from "../testing/fixtures";
import type { ProgramState, UserData, Workout, WorkoutExercise, WorkoutSet } from "../types";
import { finalizeWorkout } from "./logging";
import { asksForEffort, bestSet, nextTimeSteps, compareScore, liveSetFlags, nextPrescription, previousSameSession, recordBaseline, sessionOutcome, setHitTarget, setScore } from "./outcome";
import { nextStep } from "./next-time";
import { buildWorkout } from "./session";

const NOW = at(2026, 3, 4, 18);

function set(over: Partial<WorkoutSet>): WorkoutSet {
  return { id: uid("s"), kind: "working", massKg: 0, completedAt: NOW, ...over };
}

function we(over: Partial<WorkoutExercise> & { sets: WorkoutSet[] }): WorkoutExercise {
  return { id: uid("we"), exerciseId: "bench_press", target: { sets: over.sets.length, repMin: 6, repMax: 8, restS: 120 }, ...over };
}

describe("set comparisons", () => {
  it("knows when a set reached its target in its own terms", () => {
    expect(setHitTarget(set({ reps: 8, targetReps: 8 }), "weight_reps")).toBe(true);
    expect(setHitTarget(set({ reps: 7, targetReps: 8 }), "weight_reps")).toBe(false);
    expect(setHitTarget(set({ durationS: 45, targetReps: 40 }), "duration")).toBe(true);
    expect(setHitTarget(set({ distanceM: 30, targetReps: 40 }), "carry")).toBe(false);
    expect(setHitTarget(set({ reps: 8 }), "weight_reps")).toBeNull();
  });

  it("scores loaded lifts by e1RM and the rest by load, then reps, seconds or metres", () => {
    expect(setScore(set({ massKg: 100, reps: 5 }), "weight_reps")[0]).toBeCloseTo(116.67, 1);
    expect(setScore(set({ massKg: 0, reps: 12 }), "bodyweight_reps")).toEqual([0, 12]);
    expect(setScore(set({ massKg: 0, durationS: 60 }), "duration")).toEqual([0, 60]);
    expect(compareScore([100, 5], [100.3, 5], "weight_reps")).toBe(0);
    expect(compareScore([0, 13], [0, 12], "bodyweight_reps")).toBe(1);
    expect(compareScore([10, 5], [0, 12], "bodyweight_reps")).toBe(1);
    const a = set({ massKg: 100, reps: 5 });
    const b = set({ massKg: 90, reps: 10 });
    expect(bestSet([a, b], "weight_reps")).toBe(b);
  });
});

describe("nextStep", () => {
  const today = we({ sets: [set({ massKg: 60, reps: 8, targetReps: 8 }), set({ massKg: 60, reps: 8, targetReps: 8 })] });

  it("reports a load increase", () => {
    const next = we({ sets: [set({ massKg: 62.5, reps: 6, targetReps: 6, completedAt: null })] });
    expect(nextStep(today, next, "weight_reps")).toEqual({ metric: "load", from: 60, to: 62.5 });
  });

  it("reports more reps at the same load, and nothing for a hold or a drop", () => {
    expect(nextStep(today, we({ sets: [set({ massKg: 60, targetReps: 9, completedAt: null })] }), "weight_reps")).toEqual({ metric: "reps", from: 8, to: 9 });
    expect(nextStep(today, we({ sets: [set({ massKg: 60, targetReps: 8, completedAt: null })] }), "weight_reps")).toBeNull();
    expect(nextStep(today, we({ sets: [set({ massKg: 55, targetReps: 10, completedAt: null })] }), "weight_reps")).toBeNull();
    expect(nextStep(today, undefined, "weight_reps")).toBeNull();
  });

  it("totals a ramp of different targets", () => {
    const ramp = we({ sets: [12, 11, 11, 10].map((r) => set({ massKg: 50, reps: r, targetReps: r })) });
    const nextRamp = we({ sets: [12, 12, 11, 11].map((r) => set({ massKg: 50, targetReps: r, completedAt: null })) });
    expect(nextStep(ramp, nextRamp, "weight_reps")).toEqual({ metric: "reps", from: 44, to: 46, total: true });
  });

  it("speaks seconds for holds", () => {
    const plank = we({ exerciseId: "plank", sets: [set({ durationS: 40, targetReps: 40 })] });
    expect(nextStep(plank, we({ exerciseId: "plank", sets: [set({ durationS: 45, targetReps: 45, completedAt: null })] }), "duration")).toEqual({ metric: "time", from: 40, to: 45 });
  });
});

function setup(): { data: UserData; program: ReturnType<typeof instantiateProgram> } {
  const program = instantiateProgram(getProgramTemplate("attia_strength_4day")!, 0, { id: "p1" });
  const state: ProgramState = { id: "me", createdAt: 0, updatedAt: 0, activeProgramId: "p1", startedAt: 0, week: 1, nextDayIndex: 0 };
  const data = emptyData({ profile: profile(), preferences: preferences({ variety: "low" }), gymProfiles: [gym([...ALL_EQUIPMENT])], programs: [program], programState: state });
  return { data, program };
}

/** Check off every set as prescribed (reps = target), `extra` reps more on working sets. */
function doAll(w: Workout, extra = 0): Workout {
  return finalizeWorkout(
    {
      ...w,
      exercises: w.exercises.map((e) => ({
        ...e,
        sets: e.sets.map((s) => {
          const t = s.targetReps ?? s.reps ?? 0;
          const v = s.kind === "working" ? t + extra : t;
          return { ...s, reps: s.reps != null ? v : s.reps, durationS: s.durationS != null ? v : s.durationS, distanceM: s.distanceM != null ? v : s.distanceM, rir: s.kind === "working" ? (s.targetRir ?? 2) : null, completedAt: w.startedAt + 60_000 };
        }),
      })),
    },
    w.startedAt + 3_600_000,
  );
}

describe("sessionOutcome", () => {
  it("summarises a program session: every target hit, the week's hard sets against the plan", () => {
    const { data, program } = setup();
    const built = buildWorkout(data, { programDay: program.days[0]!, now: NOW, newId: () => uid("g") });
    const w = doAll(built);
    const o = sessionOutcome({ ...data, workouts: [w] }, w.id)!;
    expect(o.targets.total).toBeGreaterThan(0);
    expect(o.targets.hit).toBe(o.targets.total);
    expect(o.workingSets).toBe(w.exercises.reduce((a, e) => a + e.sets.filter((s) => s.kind === "working").length, 0));
    expect(o.durationS).toBe(3600);
    expect(o.week.plannedHardSets).toBeGreaterThan(0);
    expect(o.week.hardSets).toBe(o.hardSets);
    expect(o.week.sessions).toBe(1);
    expect(o.previous).toBeNull();
    expect(o.skippedExercises).toBe(0);
    // First time: nothing to compare against, and the first exposure is a baseline, not a record.
    expect(o.exercises.every((e) => e.vsLast === null)).toBe(true);
    expect(o.records).toEqual([]);
    for (const e of o.exercises) if (e.next) expect(e.next.to).toBeGreaterThan(e.next.from);
  });

  it("compares with the last time the day was done and names what goes up next time", () => {
    const { data, program } = setup();
    const first = doAll(buildWorkout(data, { programDay: program.days[0]!, now: NOW, newId: () => uid("g") }));
    const d2 = { ...data, workouts: [first] };
    // Beat every target by two reps: the engine raises something next time.
    const second = doAll(buildWorkout(d2, { programDay: program.days[0]!, now: NOW + 7 * DAY, newId: () => uid("g") }), 2);
    const all = { ...data, workouts: [first, second] };
    expect(previousSameSession(all.workouts, second)?.id).toBe(first.id);
    const o = sessionOutcome(all, second.id)!;
    expect(o.previous?.workoutId).toBe(first.id);
    expect(o.volumeKg).toBeGreaterThan(o.previous!.volumeKg);
    expect(o.exercises.some((e) => e.vsLast === "better")).toBe(true);
    expect(o.exercises.some((e) => e.next != null)).toBe(true);
    expect(o.records.length).toBeGreaterThan(0);
    expect(o.exercises.filter((e) => e.record).length).toBe(o.records.length);
  });

  it("works for a workout without a program, and is null when nothing was logged", () => {
    const data = emptyData({ profile: profile() });
    const w = workout(NOW, [{ id: "bench_press", sets: [[60, 8], [60, 8]] }], { name: "Workout" });
    const o = sessionOutcome({ ...data, workouts: [w] }, w.id)!;
    expect(o.exercises).toHaveLength(1);
    expect(o.targets).toEqual({ hit: 0, total: 0 });
    expect(o.week.plannedHardSets).toBeNull();
    expect(nextPrescription({ ...data, workouts: [w] }, w, NOW + 1).has("bench_press")).toBe(true);
    const nothing = { ...w, id: "empty", exercises: [] };
    expect(sessionOutcome({ ...data, workouts: [nothing] }, "empty")).toBeNull();
    expect(sessionOutcome(data, "missing")).toBeNull();
  });
});

describe("nextTimeSteps", () => {
  it("puts main lifts and load increases first", () => {
    const base = { workoutExerciseId: "x", tracking: "weight_reps" as const, sets: 1, best: set({}), e1rmKg: 0, targets: { hit: 0, total: 0 }, vsLast: null, record: null };
    const primer = { ...base, exerciseId: "bird_dog", role: "primer" as const, next: { metric: "reps" as const, from: 8, to: 9 } };
    const acc = { ...base, exerciseId: "curl", role: "accessory" as const, next: { metric: "reps" as const, from: 10, to: 11 } };
    const accLoad = { ...base, exerciseId: "fly", role: "accessory" as const, next: { metric: "load" as const, from: 10, to: 12 } };
    const main = { ...base, exerciseId: "squat", role: "main" as const, next: { metric: "reps" as const, from: 5, to: 6 } };
    const hold = { ...base, exerciseId: "row", role: "secondary" as const, next: null };
    expect(nextTimeSteps([primer, acc, accLoad, hold, main]).map((e) => e.exerciseId)).toEqual(["squat", "fly", "curl", "bird_dog"]);
  });
});

describe("live set marks", () => {
  const none = { e1rmKg: null, reps: [] };

  it("marks a record only over an earlier best, and once per level within a session", () => {
    const a = set({ massKg: 100, reps: 5, completedAt: NOW });
    const b = set({ massKg: 100, reps: 5, completedAt: NOW + 1 });
    const c = set({ massKg: 100, reps: 6, completedAt: NOW + 2 });
    const e = we({ sets: [a, b, c] });
    const flags = liveSetFlags(e, { tracking: "weight_reps", measure: "e1rm", baseline: { e1rmKg: 110, reps: [] }, previous: null });
    expect(flags.get(a.id)).toBe("record");
    expect(flags.get(b.id)).toBeUndefined();
    expect(flags.get(c.id)).toBe("record");
    // The first time ever is a baseline, not a record.
    expect(liveSetFlags(e, { tracking: "weight_reps", measure: "e1rm", baseline: none, previous: null }).size).toBe(0);
  });

  it("marks rep records for accessories and 'better' against the same set last time", () => {
    const a = set({ massKg: 12, reps: 13, completedAt: NOW });
    const b = set({ massKg: 12, reps: 11, completedAt: NOW + 1 });
    const e = we({ exerciseId: "dumbbell_curl", sets: [a, b] });
    const prev = [set({ massKg: 12, reps: 12 }), set({ massKg: 12, reps: 10 })];
    const flags = liveSetFlags(e, { tracking: "weight_reps", measure: "best_set", baseline: { e1rmKg: 17, reps: [{ massKg: 12, reps: 12 }] }, previous: prev });
    expect(flags.get(a.id)).toBe("record");
    expect(flags.get(b.id)).toBe("better");
    const bw = we({ exerciseId: "pull_up", sets: [set({ reps: 9 })] });
    expect([...liveSetFlags(bw, { tracking: "bodyweight_reps", measure: "e1rm", baseline: none, previous: [set({ reps: 8 })] }).values()]).toEqual(["better"]);
  });

  it("reads the baseline from completed sessions before this one and lift benchmarks", () => {
    const old = workout(NOW - 7 * DAY, [{ id: "bench_press", sets: [[80, 5]] }]);
    const later = workout(NOW + DAY, [{ id: "bench_press", sets: [[120, 5]] }]);
    const b = recordBaseline({ workouts: [old, later], benchmarkResults: [] }, "bench_press", { before: NOW });
    expect(b.e1rmKg).toBeCloseTo(80 * (1 + 5 / 30), 3);
    expect(b.reps).toEqual([{ massKg: 80, reps: 5 }]);
    expect(recordBaseline({ workouts: [], benchmarkResults: [] }, "bench_press", { before: NOW }).e1rmKg).toBeNull();
  });
});

describe("asksForEffort", () => {
  const doneSets = (rir: number | null, n = 2) => Array.from({ length: n }, () => set({ massKg: 50, reps: 8, targetRir: rir }));
  it("asks after the last hard working set of rep-based work", () => {
    expect(asksForEffort({ sets: doneSets(2), role: "main", rir: null }, "weight_reps")).toBe(true);
    expect(asksForEffort({ sets: doneSets(null), rir: null }, "weight_reps")).toBe(true);
  });
  it("does not ask for primers, carries, holds, easy sets, answered or unfinished exercises", () => {
    expect(asksForEffort({ sets: doneSets(4), role: "primer", rir: null }, "bodyweight_reps")).toBe(false);
    expect(asksForEffort({ sets: doneSets(4), role: "accessory", rir: null }, "weight_reps")).toBe(false);
    expect(asksForEffort({ sets: doneSets(2), role: "carry", rir: null }, "carry")).toBe(false);
    expect(asksForEffort({ sets: doneSets(2), rir: null }, "duration")).toBe(false);
    expect(asksForEffort({ sets: doneSets(2), rir: 2 }, "weight_reps")).toBe(false);
    expect(asksForEffort({ sets: [...doneSets(2), set({ completedAt: null })], rir: null }, "weight_reps")).toBe(false);
    expect(asksForEffort({ sets: doneSets(2).map((s) => ({ ...s, rir: 1 })), rir: null }, "weight_reps")).toBe(false);
  });
});
