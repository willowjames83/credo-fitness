/**
 * Personal records, judged in each lift's one measure (`liftMeasure`):
 *
 *  - Loaded compound lifts ("e1rm"): a new all-time best performed e1RM for an exercise that
 *    already had one.
 *  - Isolation and accessory work ("best_set"): a better set. Either more reps than ever at that
 *    load or heavier, at a load the lifter has used before (a first set at a new, lighter load is a
 *    baseline, not a record), or a heavier load than ever done for the prescribed reps.
 *  - Power work ("load"): a heavier load than ever done for the prescribed reps. More reps at the
 *    same load is not the point of power work, so it never makes a record.
 *
 * Set records are stored as `kind: "reps"` (the set is the record): `previousReps` is the best
 * reps before at that load or heavier, or null for a heaviest-yet load. `recordKind` tells them
 * apart for wording.
 *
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
import { liftMeasure, measuredBySet, type LiftMeasure } from "./measure";

/** Improvements smaller than this (kg) are float noise, not records. */
const MIN_IMPROVEMENT_KG = 0.05;
const EPS = 1e-6;

/** True when an exercise's records are judged by the set (power and accessory work), not by an e1RM. */
export function isAccessoryForRecords(ex: Pick<WorkoutExercise, "exerciseId">, custom?: CustomLookup): boolean {
  return measuredBySet(liftMeasure(getExercise(ex.exerciseId, custom)));
}

/** What a record is, for wording: a new est. 1RM, more reps at a load, or a heaviest-yet load. */
export type RecordKind = "e1rm" | "reps" | "load";

export function recordKind(pr: Pick<PersonalRecord, "kind" | "previousReps">): RecordKind {
  if (pr.kind !== "reps") return "e1rm";
  return pr.previousReps == null ? "load" : "reps";
}

/**
 * Whether one set is a record for a set-measured lift against everything done before it
 * (`prior`, completed load × reps pairs). Null when it is not; else the best reps before at that
 * load or heavier (`previousReps`), null for a heaviest-yet load. No prior sets: a baseline.
 */
export function setRecord(
  measure: LiftMeasure,
  set: { massKg: number; reps: number },
  prior: ReadonlyArray<{ massKg: number; reps: number }>,
  targetReps: number,
): { previousReps: number | null } | null {
  if (prior.length === 0 || set.massKg <= 0 || set.reps <= 0) return null;
  const heaviest = Math.max(...prior.map((x) => x.massKg));
  if (set.massKg > heaviest + EPS && set.reps >= targetReps) return { previousReps: null };
  if (measure !== "best_set") return null;
  // The first time at a load is a baseline for that load, even when a heavier load was done for
  // fewer reps: dropping the weight and doing more reps is not a record.
  if (!prior.some((x) => Math.abs(x.massKg - set.massKg) < 0.01)) return null;
  const prev = Math.max(...prior.filter((x) => x.massKg >= set.massKg - EPS).map((x) => x.reps));
  return set.reps > prev ? { previousReps: prev } : null;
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

  const measures = new Map<Id, LiftMeasure>();
  const measureOf = (id: Id) => {
    let m = measures.get(id);
    if (!m) measures.set(id, (m = liftMeasure(getExercise(id, opts.custom))));
    return m;
  };
  const best = new Map<Id, number>();
  /** Set-measured lifts: every completed (load, reps) pair per exercise. */
  const setLog = new Map<Id, Array<{ massKg: number; reps: number }>>();
  const prs: PersonalRecord[] = [];
  for (const ev of events) {
    if (ev.kind === "bench") {
      best.set(ev.exerciseId, Math.max(best.get(ev.exerciseId) ?? 0, ev.e1rmKg));
      continue;
    }
    const w = ev.workout;
    // Set records: a heaviest-yet load beats more reps; then the most extra reps, then the heavier set.
    const setTop = new Map<Id, { prev: number | null; massKg: number; reps: number; e: number; at: Timestamp }>();
    const rank = (t: { prev: number | null; massKg: number; reps: number }) => (t.prev == null ? 1e6 + t.massKg : t.reps - t.prev + t.massKg * 1e-3);
    for (const ex of w.exercises) {
      const measure = measureOf(ex.exerciseId);
      if (!measuredBySet(measure)) continue;
      const log = setLog.get(ex.exerciseId) ?? [];
      for (const s of completedWorkingSetsAsOf(ex, w, asOf)) {
        const set = { massKg: s.massKg, reps: s.reps ?? 0 };
        const rec = setRecord(measure, set, log, s.targetReps ?? ex.target.repMin);
        if (!rec) continue;
        const cand = { prev: rec.previousReps, ...set, e: performedE1rm(s), at: setTime(s, w) };
        const cur = setTop.get(ex.exerciseId);
        if (!cur || rank(cand) > rank(cur)) setTop.set(ex.exerciseId, cand);
      }
    }
    for (const ex of w.exercises) {
      if (!measuredBySet(measureOf(ex.exerciseId))) continue;
      const log = setLog.get(ex.exerciseId) ?? [];
      for (const s of completedWorkingSetsAsOf(ex, w, asOf)) if ((s.reps ?? 0) > 0 && s.massKg > 0) log.push({ massKg: s.massKg, reps: s.reps ?? 0 });
      setLog.set(ex.exerciseId, log);
    }
    for (const [exerciseId, t] of setTop) {
      prs.push({ exerciseId, workoutId: w.id, achievedAt: t.at, e1rmKg: t.e, previousE1rmKg: null, set: { massKg: t.massKg, reps: t.reps }, kind: "reps", previousReps: t.prev });
    }
    // e1RM records: the best set per exercise in this workout.
    const top = new Map<Id, { e: number; massKg: number; reps: number; at: Timestamp }>();
    for (const ex of w.exercises) {
      if (measureOf(ex.exerciseId) !== "e1rm") continue;
      for (const s of completedWorkingSetsAsOf(ex, w, asOf)) {
        const e = performedE1rm(s);
        if (e <= 0) continue;
        const cur = top.get(ex.exerciseId);
        if (!cur || e > cur.e) top.set(ex.exerciseId, { e, massKg: s.massKg, reps: s.reps ?? 0, at: setTime(s, w) });
      }
    }
    for (const [exerciseId, t] of top) {
      const prev = best.get(exerciseId);
      if (prev !== undefined && t.e > prev + MIN_IMPROVEMENT_KG) {
        prs.push({ exerciseId, workoutId: w.id, achievedAt: t.at, e1rmKg: t.e, previousE1rmKg: prev, set: { massKg: t.massKg, reps: t.reps } });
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
