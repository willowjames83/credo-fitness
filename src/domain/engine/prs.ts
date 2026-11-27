/**
 * Personal records: a PR is a new all-time best e1RM for an exercise that already had one.
 * The first time an exercise is logged sets a baseline, not a PR. Lift benchmark results
 * (e.g. onboarding 1RMs) count as baselines but are not themselves PRs.
 *
 * Honesty rule: PRs compare the *performed* e1RM (load × reps actually done, Epley, no RIR
 * credit). Reporting more reps in reserve on the same set raises the RIR-aware estimate used
 * for prescriptions, but never creates a PR.
 */
import { BENCHMARK_BY_ID } from "../catalog/benchmarks";
import { completedWorkingSetsAsOf, isLive, setTime, workoutsAsOf } from "../records";
import type { BenchmarkResult, Id, PersonalRecord, Timestamp, Workout } from "../types";
import { performedE1rm } from "./e1rm";

/** Improvements smaller than this (kg) are float noise, not records. */
const MIN_IMPROVEMENT_KG = 0.05;

/** All PRs, oldest first. At most one PR per exercise per workout (its best set). */
export function personalRecords(
  workouts: readonly Workout[],
  opts: { asOf?: Timestamp; benchmarks?: readonly BenchmarkResult[] } = {},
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
  const prs: PersonalRecord[] = [];
  for (const ev of events) {
    if (ev.kind === "bench") {
      best.set(ev.exerciseId, Math.max(best.get(ev.exerciseId) ?? 0, ev.e1rmKg));
      continue;
    }
    const w = ev.workout;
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
      if (prev !== undefined && t.e > prev + MIN_IMPROVEMENT_KG) {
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
  return prs;
}

/** PRs set in one workout (for the summary screen). */
export function prsForWorkout(
  workouts: readonly Workout[],
  workoutId: Id,
  benchmarks?: readonly BenchmarkResult[],
): PersonalRecord[] {
  return personalRecords(workouts, { benchmarks }).filter((p) => p.workoutId === workoutId);
}
