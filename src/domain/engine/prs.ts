/**
 * Personal records: a PR is a new all-time best e1RM for an exercise that already had one.
 * Accessory lifts (isolation work, or an exercise logged in the accessory role) do not get
 * estimated-1RM records: a Hammer Curl 1RM is noise. They get rep records instead: more reps
 * than ever before at that load or heavier, at a load the lifter has used before (a first set
 * at a new, lighter load is a baseline, not a record).
 * The first time an exercise is logged sets a baseline, not a PR. Lift benchmark results
 * (e.g. onboarding 1RMs) count as baselines but are not themselves PRs.
 *
 * Honesty rule: PRs compare the *performed* e1RM (load × reps actually done, Epley, no RIR
 * credit). Reporting more reps in reserve on the same set raises the RIR-aware estimate used
 * for prescriptions, but never creates a PR.
 */
import { BENCHMARK_BY_ID } from "../catalog/benchmarks";
import { getExercise, type CustomLookup } from "../catalog/exercises";
import { completedWorkingSetsAsOf, isLive, setTime, workoutsAsOf } from "../records";
import type { BenchmarkResult, Id, PersonalRecord, Timestamp, Workout, WorkoutExercise } from "../types";
import { performedE1rm } from "./e1rm";

/** Improvements smaller than this (kg) are float noise, not records. */
const MIN_IMPROVEMENT_KG = 0.05;

/** True when an exercise counts as accessory work for records (rep records, no e1RM records). */
export function isAccessoryForRecords(ex: Pick<WorkoutExercise, "exerciseId" | "role">, custom?: CustomLookup): boolean {
  if (ex.role) return ex.role === "accessory";
  const def = getExercise(ex.exerciseId, custom);
  return !!def && def.tracking === "weight_reps" && !def.compound;
}

/** All PRs, oldest first. At most one PR per exercise per workout (its best set). */
export function personalRecords(
  workouts: readonly Workout[],
  opts: { asOf?: Timestamp; benchmarks?: readonly BenchmarkResult[]; custom?: CustomLookup } = {},
): PersonalRecord[] {
  const asOf = opts.asOf ?? Number.POSITIVE_INFINITY;
  type Event =
    | { at: Timestamp; kind: "bench"; exerciseId: Id; e1rmKg: number }
    | { at: Timestamp; kind: "workout"; workout: Workout };
  const events: Event[] = [];
  for (const b of opts.benchmarks ?? []) {
    const def = BENCHMARK_BY_ID.get(b.benchmarkId);
    if (!isLive(b) || b.testedAt > asOf || !def?.linkedExerciseId || def.unit !== "kg" || def.id === "farmer_carry") continue;
    events.push({ at: b.testedAt, kind: "bench", exerciseId: def.linkedExerciseId, e1rmKg: b.value });
  }
  for (const w of workoutsAsOf(workouts, asOf)) events.push({ at: w.startedAt, kind: "workout", workout: w });
  events.sort((a, b) => a.at - b.at || (a.kind === "bench" ? -1 : 1));

  const best = new Map<Id, number>();
  /** Accessory history: every completed (load, reps) pair per exercise. */
  const repLog = new Map<Id, Array<{ massKg: number; reps: number }>>();
  const prs: PersonalRecord[] = [];
  for (const ev of events) {
    if (ev.kind === "bench") {
      best.set(ev.exerciseId, Math.max(best.get(ev.exerciseId) ?? 0, ev.e1rmKg));
      continue;
    }
    const w = ev.workout;
    const accessory = new Set<Id>();
    // Rep records for accessory work: the set that beats the previous best reps at its load or heavier by most.
    const repTop = new Map<Id, { gain: number; prev: number; massKg: number; reps: number; e: number; at: Timestamp }>();
    for (const ex of w.exercises) {
      if (!isAccessoryForRecords(ex, opts.custom)) continue;
      accessory.add(ex.exerciseId);
      const log = repLog.get(ex.exerciseId) ?? [];
      for (const s of completedWorkingSetsAsOf(ex, w, asOf)) {
        const reps = s.reps ?? 0;
        if (reps <= 0 || s.massKg <= 0) continue;
        const atLoad = log.filter((x) => x.massKg >= s.massKg - 1e-6).map((x) => x.reps);
        // The first time at a load is a baseline for that load, even when a heavier load was done
        // for fewer reps: dropping the weight and doing more reps is not a record.
        const doneBefore = log.some((x) => Math.abs(x.massKg - s.massKg) < 0.01);
        if (atLoad.length > 0 && doneBefore) {
          const prev = Math.max(...atLoad);
          const gain = reps - prev;
          const cur = repTop.get(ex.exerciseId);
          if (gain > 0 && (!cur || gain > cur.gain || (gain === cur.gain && s.massKg > cur.massKg))) {
            repTop.set(ex.exerciseId, { gain, prev, massKg: s.massKg, reps, e: performedE1rm(s), at: setTime(s, w) });
          }
        }
      }
    }
    for (const ex of w.exercises) {
      if (!accessory.has(ex.exerciseId)) continue;
      const log = repLog.get(ex.exerciseId) ?? [];
      for (const s of completedWorkingSetsAsOf(ex, w, asOf)) if ((s.reps ?? 0) > 0 && s.massKg > 0) log.push({ massKg: s.massKg, reps: s.reps ?? 0 });
      repLog.set(ex.exerciseId, log);
    }
    for (const [exerciseId, t] of repTop) {
      prs.push({ exerciseId, workoutId: w.id, achievedAt: t.at, e1rmKg: t.e, previousE1rmKg: null, set: { massKg: t.massKg, reps: t.reps }, kind: "reps", previousReps: t.prev });
    }
    // Best set per exercise in this workout.
    const top = new Map<Id, { e: number; massKg: number; reps: number; at: Timestamp }>();
    for (const ex of w.exercises) {
      for (const s of completedWorkingSetsAsOf(ex, w, asOf)) {
        const e = performedE1rm(s);
        if (e <= 0) continue;
        const cur = top.get(ex.exerciseId);
        if (!cur || e > cur.e) top.set(ex.exerciseId, { e, massKg: s.massKg, reps: s.reps ?? 0, at: setTime(s, w) });
      }
    }
    for (const [exerciseId, t] of top) {
      const prev = best.get(exerciseId);
      // Accessories keep an e1RM baseline (prescriptions use it) but never report one as a record.
      if (prev !== undefined && t.e > prev + MIN_IMPROVEMENT_KG && !accessory.has(exerciseId)) {
        prs.push({
          exerciseId,
          workoutId: w.id,
          achievedAt: t.at,
          e1rmKg: t.e,
          previousE1rmKg: prev,
          set: { massKg: t.massKg, reps: t.reps },
        });
      }
      best.set(exerciseId, Math.max(prev ?? 0, t.e));
    }
  }
  return prs.sort((a, b) => a.achievedAt - b.achievedAt);
}

/** PRs set in one workout (for the summary screen). */
export function prsForWorkout(
  workouts: readonly Workout[],
  workoutId: Id,
  benchmarks?: readonly BenchmarkResult[],
  custom?: CustomLookup,
): PersonalRecord[] {
  return personalRecords(workouts, { benchmarks, custom }).filter((p) => p.workoutId === workoutId);
}
