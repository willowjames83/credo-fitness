/**
 * Estimated one-rep max (Epley) and per-exercise history. Logged sets and lift benchmark
 * results (including onboarding 1RMs) are treated uniformly as e1RM sources.
 *
 * RIR-aware (PROGRAMMING.md §3.4): a set of r reps with k reps in reserve counts as r + k reps
 * for estimation, capped at 12 total (Epley drifts high beyond ~12 reps; a set already above 12
 * keeps its own reps). k is the set's own RIR when logged, else the exercise's post-exercise RIR
 * applied to its last completed working set (the RIR question asks about the hardest set, which is
 * almost always the last). Sets with no RIR and benchmark results are unchanged.
 *
 * Personal records are judged on the *performed* e1RM (reps actually done, no RIR credit) so a
 * PR is always a better performance, never just a higher reported RIR — see `performedE1rm`.
 */
import { BENCHMARK_BY_ID } from "../catalog/benchmarks";
import { getExercise, loadSides, type CustomLookup } from "../catalog/exercises";
import { completedWorkingSetsAsOf, isLive, setTime, workoutsAsOf } from "../records";
import type { BenchmarkResult, Id, Timestamp, Workout, WorkoutSet } from "../types";

/** Epley: w × (1 + reps / 30); a single is the load itself; no reps → 0. */
export function epley(massKg: number, reps: number): number {
  if (!(reps > 0) || !(massKg > 0)) return 0;
  if (reps === 1) return massKg;
  return massKg * (1 + reps / 30);
}

/** Load you could lift for `reps` given an e1RM (inverse Epley). */
export function loadForReps(e1rmKg: number, reps: number): number {
  if (!(e1rmKg > 0) || !(reps > 0)) return 0;
  if (reps === 1) return e1rmKg;
  return e1rmKg / (1 + reps / 30);
}

/** Rep total used for estimation is capped here (§3.4). */
export const RIR_E1RM_REP_CAP = 12;

/** Reps credited for estimation: reps + RIR, capped at 12 (never fewer than the reps done). */
export function effectiveReps(reps: number, rir: number | null | undefined): number {
  if (!(reps > 0)) return 0;
  if (rir == null || !(rir > 0)) return reps;
  return Math.max(reps, Math.min(RIR_E1RM_REP_CAP, reps + rir));
}

/**
 * e1RM of a set's external load (0 for unloaded or rep-less sets), crediting the set's RIR (or
 * `fallbackRir` when the set has none).
 */
export function setE1rm(set: Pick<WorkoutSet, "massKg" | "reps"> & { rir?: number | null }, fallbackRir?: number | null): number {
  return epley(set.massKg, effectiveReps(set.reps ?? 0, set.rir ?? fallbackRir ?? null));
}

/** e1RM from the reps actually performed (no RIR credit). Used for PRs. */
export function performedE1rm(set: Pick<WorkoutSet, "massKg" | "reps">): number {
  return epley(set.massKg, set.reps ?? 0);
}

/**
 * RIR to credit to each set of an exercise entry: the set's own RIR, else the exercise RIR on
 * the last set only.
 */
export function setRirs(sets: readonly Pick<WorkoutSet, "rir">[], exerciseRir: number | null | undefined): Array<number | null> {
  return sets.map((s, i) => s.rir ?? (i === sets.length - 1 ? exerciseRir ?? null : null));
}

export interface E1rmSource {
  at: Timestamp;
  e1rmKg: number;
  source: "set" | "benchmark";
  workoutId?: Id;
  benchmarkResultId?: Id;
  set?: { massKg: number; reps: number };
  /** Bodyweight at the time (for relative strength). */
  bodyMassKg: number;
}

export interface E1rmQuery {
  /** Only sources at or after this time. */
  since?: Timestamp;
  /** Only sources at or before this time (default: everything). */
  asOf?: Timestamp;
  /** Lift benchmark results (e.g. onboarding 1RMs) that also count. */
  benchmarks?: readonly BenchmarkResult[];
}

/** Every e1RM data point for an exercise, oldest first. */
export function e1rmSources(workouts: readonly Workout[], exerciseId: Id, q: E1rmQuery = {}): E1rmSource[] {
  const asOf = q.asOf ?? Number.POSITIVE_INFINITY;
  const since = q.since ?? Number.NEGATIVE_INFINITY;
  const out: E1rmSource[] = [];
  for (const w of workoutsAsOf(workouts, asOf)) {
    for (const ex of w.exercises) {
      if (ex.exerciseId !== exerciseId) continue;
      const done = completedWorkingSetsAsOf(ex, w, asOf);
      const rirs = setRirs(done, ex.rir);
      for (const [i, s] of done.entries()) {
        const at = setTime(s, w);
        if (at < since) continue;
        const e = setE1rm({ ...s, rir: rirs[i] });
        if (e > 0) {
          out.push({
            at,
            e1rmKg: e,
            source: "set",
            workoutId: w.id,
            set: { massKg: s.massKg, reps: s.reps ?? 0 },
            bodyMassKg: w.bodyMassKg,
          });
        }
      }
    }
  }
  for (const b of q.benchmarks ?? []) {
    if (!isLive(b) || b.testedAt > asOf || b.testedAt < since) continue;
    if (BENCHMARK_BY_ID.get(b.benchmarkId)?.linkedExerciseId !== exerciseId) continue;
    const def = BENCHMARK_BY_ID.get(b.benchmarkId);
    if (!def || def.unit !== "kg" || def.id === "farmer_carry") continue;
    if (b.value > 0) {
      out.push({ at: b.testedAt, e1rmKg: b.value, source: "benchmark", benchmarkResultId: b.id, bodyMassKg: b.bodyMassKg });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Highest e1RM in the window, or null. Ties go to the most recent source. */
export function bestE1rm(workouts: readonly Workout[], exerciseId: Id, q: E1rmQuery = {}): E1rmSource | null {
  let best: E1rmSource | null = null;
  for (const s of e1rmSources(workouts, exerciseId, q)) {
    if (!best || s.e1rmKg >= best.e1rmKg) best = s;
  }
  return best;
}

export interface ExerciseSession {
  workoutId: Id;
  at: Timestamp;
  /** Set with the highest e1RM (loaded sets), else the set with the most reps. */
  bestSet: { massKg: number; reps: number } | null;
  /** RIR-aware best e1RM; 0 when no set carried external load. */
  e1rmKg: number;
  /** Best e1RM from reps actually performed (no RIR credit); used for PRs and stall checks. */
  performedE1rmKg: number;
  /** Heaviest completed working load. */
  topMassKg: number;
  /** Σ load × reps (× 2 for per-side exercises). */
  volumeKg: number;
  sets: number;
  totalReps: number;
  maxReps: number;
  maxDurationS: number;
  maxDistanceM: number;
  /** Post-exercise RIR, else the lowest per-set RIR at the working load, else null. */
  rir: number | null;
  /** Reps of every completed working set, in order. */
  reps: number[];
  /** Per-set RIR as logged (null where the set has none), in order. */
  setRirs: Array<number | null>;
  /**
   * Per-set RIR from the first set at `topMassKg` on, in line with `topSetReps`. Lighter sets
   * before it were on the way up to the working load, so their effort says nothing about it.
   */
  settledRirs: Array<number | null>;
  /** Reps of the sets performed at `topMassKg`, in order. */
  topSetReps: number[];
  /**
   * The lighter load the session came down to after every set at the top one left nothing in
   * reserve, with the sets done there; null when it did not.
   */
  eased: { massKg: number; reps: number[]; rirs: Array<number | null> } | null;
  /** Target the session was prescribed, when known. */
  target: { repMin: number; repMax: number } | null;
}

/**
 * Per-session summary of one exercise, oldest first. Several entries of the same exercise in a
 * workout are merged into one session.
 */
export function exerciseHistory(
  workouts: readonly Workout[],
  exerciseId: Id,
  opts: { asOf?: Timestamp; custom?: CustomLookup } = {},
): ExerciseSession[] {
  const asOf = opts.asOf ?? Number.POSITIVE_INFINITY;
  const def = getExercise(exerciseId, opts.custom);
  const sideFactor = loadSides(def);
  const out: ExerciseSession[] = [];
  for (const w of workoutsAsOf(workouts, asOf)) {
    const entries = w.exercises.filter((e) => e.exerciseId === exerciseId);
    if (entries.length === 0) continue;
    const perEntry = entries.map((e) => {
      const done = completedWorkingSetsAsOf(e, w, asOf);
      return { done, rirs: setRirs(done, e.rir) };
    });
    const sets = perEntry.flatMap((p) => p.done);
    const rirs = perEntry.flatMap((p) => p.rirs);
    if (sets.length === 0) continue;
    let bestSet: ExerciseSession["bestSet"] = null;
    let bestE = 0;
    let bestPerformed = 0;
    let maxReps = 0;
    for (const [i, s] of sets.entries()) {
      const reps = s.reps ?? 0;
      const e = setE1rm({ ...s, rir: rirs[i] });
      bestPerformed = Math.max(bestPerformed, performedE1rm(s));
      if (e > bestE) {
        bestE = e;
        bestSet = { massKg: s.massKg, reps };
      }
      maxReps = Math.max(maxReps, reps);
    }
    if (!bestSet && maxReps > 0) {
      const s = sets.find((x) => (x.reps ?? 0) === maxReps);
      bestSet = { massKg: s?.massKg ?? 0, reps: maxReps };
    }
    const exRir = entries.map((e) => e.rir).find((r) => r != null);
    const topMassKg = Math.max(0, ...sets.map((s) => s.massKg));
    const atTop = (s: WorkoutSet) => Math.abs(s.massKg - topMassKg) < 1e-6;
    const settledRirs = sets.slice(Math.max(0, sets.findIndex(atTop))).map((s) => s.rir ?? null);
    const loggedRirs = settledRirs.filter((r): r is number => r != null);
    const down = sets[sets.length - 1]!.massKg;
    const lighter = sets.filter((s) => Math.abs(s.massKg - down) < 1e-6);
    const eased =
      down > 0 && down < topMassKg - 1e-6 && sets.filter(atTop).every((s) => s.rir === 0)
        ? { massKg: down, reps: lighter.map((s) => s.reps ?? 0), rirs: lighter.map((s) => s.rir ?? null) }
        : null;
    const first = entries[0];
    out.push({
      workoutId: w.id,
      at: Math.max(...sets.map((s) => setTime(s, w))),
      bestSet,
      e1rmKg: bestE,
      performedE1rmKg: bestPerformed,
      topMassKg,
      volumeKg: sets.reduce((acc, s) => acc + s.massKg * (s.reps ?? 0) * sideFactor, 0),
      sets: sets.length,
      totalReps: sets.reduce((acc, s) => acc + (s.reps ?? 0), 0),
      maxReps,
      maxDurationS: Math.max(0, ...sets.map((s) => s.durationS ?? 0)),
      maxDistanceM: Math.max(0, ...sets.map((s) => s.distanceM ?? 0)),
      rir: exRir ?? (loggedRirs.length > 0 ? Math.min(...loggedRirs) : null),
      reps: sets.map((s) => s.reps ?? 0),
      setRirs: sets.map((s) => s.rir ?? null),
      settledRirs,
      topSetReps: sets.filter(atTop).map((s) => s.reps ?? 0),
      eased,
      target: first ? { repMin: first.target.repMin, repMax: first.target.repMax } : null,
    });
  }
  return out;
}

/** Ids of every exercise that appears with at least one completed working set. */
export function loggedExerciseIds(workouts: readonly Workout[], asOf?: Timestamp): Id[] {
  const ids = new Set<Id>();
  for (const w of workoutsAsOf(workouts, asOf)) {
    for (const e of w.exercises) {
      if (completedWorkingSetsAsOf(e, w, asOf ?? Number.POSITIVE_INFINITY).length > 0) ids.add(e.exerciseId);
    }
  }
  return [...ids];
}
