/**
 * What a finished session did, for the summary and the session detail: targets hit, each
 * exercise against the last time it was done, what the engine prescribes higher next time,
 * records, the comparison with the last time this day was trained, and what it added to the
 * week's hard sets. Everything is computed from the log; nothing is stored.
 */
import { BENCHMARK_BY_ID } from "../catalog/benchmarks";
import { getExercise } from "../catalog/exercises";
import { isLive } from "../records";
import { sessionVolume, weekVolume } from "../selectors/volume";
import { workoutVolumeKg } from "../selectors/activity";
import type { ExerciseRole, Id, PersonalRecord, Timestamp, TrackingMode, UserData, Workout, WorkoutExercise, WorkoutSet } from "../types";
import { startOfIsoWeek } from "../units";
import { performedE1rm } from "./e1rm";
import { makeWorkoutExercise, previousPerformance } from "./logging";
import { prsForWorkout } from "./prs";
import { buildWorkout } from "./session";
import { weeklyVolume } from "./volume";

/** What a "next time" step raises: the load (kg), the reps, the hold (s) or the distance (m). */
export type OutcomeMetric = "load" | "reps" | "time" | "distance";

export interface NextStep {
  metric: OutcomeMetric;
  /** Today's value (kg for load, reps, seconds or metres). */
  from: number;
  /** The engine's next prescription. */
  to: number;
  /** `from` and `to` are totals over all working sets (sets with different targets). */
  total?: boolean;
}

export interface ExerciseOutcome {
  workoutExerciseId: Id;
  exerciseId: Id;
  tracking: TrackingMode;
  role: ExerciseRole | null;
  /** Completed working sets. */
  sets: number;
  /** The best completed working set, in the exercise's own terms. */
  best: WorkoutSet;
  /** Performed (Epley, no RIR credit) e1RM of the best set; 0 when unloaded. */
  e1rmKg: number;
  /** Working sets with a target, and how many reached it. */
  targets: { hit: number; total: number };
  /** The best set against the last session of this exercise; null the first time. */
  vsLast: "better" | "same" | "worse" | null;
  /** The engine's next prescription for this exercise is higher; null when it holds or drops. */
  next: NextStep | null;
  /** A record set in this session (e1RM or rep record), if any. */
  record: PersonalRecord | null;
}

export interface SessionOutcome {
  durationS: number;
  /** Completed working sets (warm-ups are not counted). */
  workingSets: number;
  /** Hard sets (working sets close enough to failure to count toward weekly volume). */
  hardSets: number;
  volumeKg: number;
  /** All working sets with a target, and how many reached it. */
  targets: { hit: number; total: number };
  exercises: ExerciseOutcome[];
  /** Exercises of the session left without a completed set (skipped, or finished early). */
  skippedExercises: number;
  records: PersonalRecord[];
  /** The last time this program day (or, without one, a session of the same name) was done. */
  previous: { workoutId: Id; at: Timestamp; volumeKg: number; workingSets: number } | null;
  /** Hard sets logged in the session's calendar week through its end, and the plan's weekly total. */
  week: { hardSets: number; plannedHardSets: number | null; sessions: number };
}

type OutcomeData = Pick<UserData, "workouts" | "customExercises" | "benchmarkResults" | "programs" | "programState" | "profile" | "preferences" | "gymProfiles" | "exerciseSettings" | "bodyMetrics">;

/** True when a completed working set reached its target (reps, seconds or metres). Sets without a target: null. */
export function setHitTarget(set: Pick<WorkoutSet, "targetReps" | "reps" | "durationS" | "distanceM">, tracking: TrackingMode | undefined): boolean | null {
  if (set.targetReps == null) return null;
  const done = tracking === "duration" ? set.durationS : tracking === "carry" ? set.distanceM : set.reps;
  return (done ?? 0) >= set.targetReps;
}

/**
 * How good a set is, comparable across sessions of one exercise: e1RM for loaded lifts; for
 * bodyweight, holds and carries the load first, then reps, seconds or metres.
 */
export function setScore(set: Pick<WorkoutSet, "massKg" | "reps" | "durationS" | "distanceM">, tracking: TrackingMode | undefined): [number, number] {
  switch (tracking) {
    case "duration":
      return [set.massKg, set.durationS ?? 0];
    case "carry":
      return [set.massKg, set.distanceM ?? 0];
    case "bodyweight_reps":
      return [set.massKg, set.reps ?? 0];
    default:
      return [performedE1rm(set), set.reps ?? 0];
  }
}

/** Compare two scores: 1 better, 0 same, −1 worse. e1RMs within 0.5% count as the same. */
export function compareScore(a: [number, number], b: [number, number], tracking: TrackingMode | undefined): 1 | 0 | -1 {
  const tol = tracking === "weight_reps" || tracking == null ? Math.max(a[0], b[0]) * 0.005 : 1e-6;
  if (a[0] > b[0] + tol) return 1;
  if (a[0] < b[0] - tol) return -1;
  if (a[1] > b[1]) return 1;
  if (a[1] < b[1]) return -1;
  return 0;
}

/** The best of some sets by `setScore`. */
export function bestSet(sets: readonly WorkoutSet[], tracking: TrackingMode | undefined): WorkoutSet | null {
  let best: WorkoutSet | null = null;
  for (const s of sets) if (!best || compareScore(setScore(s, tracking), setScore(best, tracking), tracking) > 0) best = s;
  return best;
}

const done = (e: WorkoutExercise) => e.sets.filter((s) => s.kind === "working" && !!s.completedAt);

/** The value a "next" step compares for a set: reps, seconds or metres. */
function amount(set: Pick<WorkoutSet, "reps" | "durationS" | "distanceM" | "targetReps">, tracking: TrackingMode | undefined, useTarget: boolean): number {
  if (useTarget && set.targetReps != null) return set.targetReps;
  return (tracking === "duration" ? set.durationS : tracking === "carry" ? set.distanceM : set.reps) ?? 0;
}

/**
 * Today's top working set against the engine's next prescription for the same exercise: a load
 * increase wins; at the same load, more reps (seconds, metres) per the first working set's
 * target. Only increases are returned.
 */
export function nextStep(today: WorkoutExercise, next: WorkoutExercise | undefined, tracking: TrackingMode | undefined): NextStep | null {
  if (!next) return null;
  const sets = done(today);
  const nextFirst = next.sets.find((s) => s.kind === "working");
  if (sets.length === 0 || !nextFirst) return null;
  const topKg = Math.max(...sets.map((s) => s.massKg));
  if (nextFirst.massKg > topKg + 1e-6 && topKg > 0) return { metric: "load", from: topKg, to: nextFirst.massKg };
  if (nextFirst.massKg < topKg - 1e-6) return null;
  const metric: OutcomeMetric = tracking === "duration" ? "time" : tracking === "carry" ? "distance" : "reps";
  const a = today.sets.filter((s) => s.kind === "working").map((s) => amount(s, tracking, true));
  const b = next.sets.filter((s) => s.kind === "working").map((s) => amount(s, tracking, true));
  const same = (xs: number[]) => xs.every((x) => x === xs[0]);
  // Straight sets on both sides: "8 → 9 reps". Otherwise (a ramp like 12, 11, 11, 10) the total.
  if (same(a) && same(b) && b[0]! > a[0]!) return { metric, from: a[0]!, to: b[0]! };
  if (a.length === b.length) {
    const from = a.reduce((x, y) => x + y, 0);
    const to = b.reduce((x, y) => x + y, 0);
    if (to > from) return { metric, from, to, total: true };
  }
  return null;
}

/**
 * The engine's next prescription for the exercises of a finished workout, as of `asOf` (just
 * after it): the next build of the same program day when it came from a live program, else each
 * exercise as if added by hand. Deterministic (local ids).
 */
export function nextPrescription(data: OutcomeData, workout: Workout, asOf: Timestamp): Map<Id, WorkoutExercise> {
  let n = 0;
  const newId = () => `next-${++n}`;
  const full: UserData = { cardioSessions: [], mobilitySessions: [], proteinEntries: [], proteinPresets: [], ...data } as UserData;
  const out = new Map<Id, WorkoutExercise>();
  const program = workout.programId ? data.programs.find((p) => p.id === workout.programId && isLive(p)) : undefined;
  const day = program?.days.find((d) => d.id === workout.programDayId);
  if (program && day) {
    const built = buildWorkout(full, { programDay: day, program, week: workout.programWeek ?? undefined, now: asOf, newId });
    for (const e of built.exercises) if (!out.has(e.exerciseId)) out.set(e.exerciseId, e);
  }
  for (const e of workout.exercises) {
    if (out.has(e.exerciseId) || done(e).length === 0) continue;
    if (!getExercise(e.exerciseId, data.customExercises)) continue;
    out.set(e.exerciseId, makeWorkoutExercise(full, e.exerciseId, { now: asOf, newId, target: e.target, bodyMassKg: workout.bodyMassKg }));
  }
  return out;
}

// ───────────────────────────── in-session marks ─────────────────────────────

/** A completed set's mark in the logger: a record, or better than the same set last time. */
export type SetFlag = "record" | "better";

export interface RecordBaseline {
  /** Best performed e1RM before this session (sessions and linked lift benchmarks); null when never done. */
  e1rmKg: number | null;
  /** Every completed (load, reps) pair before this session, for rep records. */
  reps: Array<{ massKg: number; reps: number }>;
}

/**
 * What a set must beat to be a record, from the log before `before` (excluding `excludeWorkoutId`).
 * Same sources as `personalRecords`: completed working sets and lift benchmarks.
 */
export function recordBaseline(
  data: Pick<UserData, "workouts" | "benchmarkResults">,
  exerciseId: Id,
  opts: { before: Timestamp; excludeWorkoutId?: Id },
): RecordBaseline {
  let e1rm: number | null = null;
  const reps: RecordBaseline["reps"] = [];
  for (const w of data.workouts) {
    if (!isLive(w) || w.status !== "completed" || w.id === opts.excludeWorkoutId || w.startedAt >= opts.before) continue;
    for (const e of w.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      for (const s of done(e)) {
        const v = performedE1rm(s);
        if (v > 0) e1rm = Math.max(e1rm ?? 0, v);
        if ((s.reps ?? 0) > 0 && s.massKg > 0) reps.push({ massKg: s.massKg, reps: s.reps ?? 0 });
      }
    }
  }
  for (const b of data.benchmarkResults ?? []) {
    const def = BENCHMARK_BY_ID.get(b.benchmarkId);
    if (!isLive(b) || b.testedAt >= opts.before || def?.linkedExerciseId !== exerciseId || def.unit !== "kg" || def.id === "farmer_carry") continue;
    e1rm = Math.max(e1rm ?? 0, b.value);
  }
  return { e1rmKg: e1rm, reps };
}

/**
 * Marks for the completed working sets of an exercise in the live logger, in completion order:
 * "record" when a set beats every earlier result (an e1RM record for main and secondary lifts, a
 * rep record at that load or heavier for accessories — as `personalRecords` counts them, so the
 * summary agrees); else "better" when it beats the same set last time. The first time an
 * exercise is logged sets a baseline, never a record.
 */
export function liveSetFlags(
  exercise: WorkoutExercise,
  ctx: { tracking: TrackingMode | undefined; accessory: boolean; baseline: RecordBaseline; previous: readonly WorkoutSet[] | null },
): Map<Id, SetFlag> {
  const out = new Map<Id, SetFlag>();
  const working = exercise.sets.filter((s) => s.kind === "working");
  const order = working.filter((s) => !!s.completedAt).sort((a, b) => (a.completedAt ?? 0) - (b.completedAt ?? 0));
  let best = ctx.baseline.e1rmKg;
  const reps = [...ctx.baseline.reps];
  const loaded = ctx.tracking === "weight_reps" || ctx.tracking == null || ctx.tracking === "bodyweight_reps";
  for (const s of order) {
    let flag: SetFlag | null = null;
    if (loaded && s.massKg > 0 && (s.reps ?? 0) > 0) {
      if (ctx.accessory) {
        const atLoad = reps.filter((x) => x.massKg >= s.massKg - 1e-6).map((x) => x.reps);
        if (ctx.baseline.reps.length > 0 && atLoad.length > 0 && (s.reps ?? 0) > Math.max(...atLoad)) flag = "record";
        reps.push({ massKg: s.massKg, reps: s.reps ?? 0 });
      } else {
        // Without an earlier best the session sets the baseline: no records at all.
        const v = performedE1rm(s);
        if (best != null && v > best + 0.05) flag = "record";
        if (best != null) best = Math.max(best, v);
      }
    }
    const prev = ctx.previous?.[working.indexOf(s)];
    if (!flag && prev && compareScore(setScore(s, ctx.tracking), setScore(prev, ctx.tracking), ctx.tracking) > 0) flag = "better";
    if (flag) out.set(s.id, flag);
  }
  return out;
}

/**
 * Whether to ask "How did it feel?" after an exercise's last working set: only for hard working
 * sets (prescribed at 3 or fewer reps in reserve, or no prescription) of rep-based work that is
 * not a primer, power drill or carry, and only when the sets don't already carry their own RIR.
 */
export function asksForEffort(exercise: Pick<WorkoutExercise, "sets" | "role" | "rir">, tracking: TrackingMode | undefined): boolean {
  if (exercise.rir != null) return false;
  if (tracking === "duration" || tracking === "carry") return false;
  if (exercise.role === "primer" || exercise.role === "power" || exercise.role === "carry") return false;
  const working = exercise.sets.filter((s) => s.kind === "working");
  if (working.length === 0 || !working.every((s) => !!s.completedAt)) return false;
  if (working.every((s) => s.rir != null)) return false;
  const rirs = working.map((s) => s.targetRir).filter((r): r is number => r != null);
  return rirs.length === 0 || Math.min(...rirs) <= 3;
}

const ROLE_RANK: Record<ExerciseRole, number> = { main: 0, secondary: 1, power: 2, accessory: 3, carry: 4, core: 5, primer: 6 };
const METRIC_RANK: Record<OutcomeMetric, number> = { load: 0, reps: 1, time: 2, distance: 3 };

/**
 * The exercises whose next prescription goes up, most telling first: main lifts before
 * secondary and accessory work before core and primers, and within a role a load increase
 * before more reps, seconds or metres. Session order breaks ties.
 */
export function nextTimeSteps(exercises: readonly ExerciseOutcome[]): ExerciseOutcome[] {
  const rank = (e: ExerciseOutcome) => (e.role ? ROLE_RANK[e.role] : 3);
  return exercises
    .map((e, i) => ({ e, i }))
    .filter((x) => x.e.next != null)
    .sort((a, b) => rank(a.e) - rank(b.e) || METRIC_RANK[a.e.next!.metric] - METRIC_RANK[b.e.next!.metric] || a.i - b.i)
    .map((x) => x.e);
}

/** The last completed session before `workout` of the same program day (or same name without one). */
export function previousSameSession(workouts: readonly Workout[], workout: Workout): Workout | null {
  let best: Workout | null = null;
  for (const w of workouts) {
    if (w.id === workout.id || !isLive(w) || w.status !== "completed" || w.kind !== "strength" || w.startedAt >= workout.startedAt) continue;
    const same = workout.programDayId ? w.programDayId === workout.programDayId : !w.programDayId && w.name === workout.name;
    if (same && (!best || w.startedAt > best.startedAt)) best = w;
  }
  return best;
}

/**
 * The outcome of one completed workout (`data.workouts` must contain it). Null when it is not
 * there or nothing was checked off.
 */
export function sessionOutcome(data: OutcomeData, workoutId: Id): SessionOutcome | null {
  const workout = data.workouts.find((w) => w.id === workoutId && isLive(w));
  if (!workout) return null;
  const custom = data.customExercises;
  const end = workout.endedAt ?? workout.startedAt;
  const records = prsForWorkout(data.workouts, workout.id, data.benchmarkResults, custom);
  const next = nextPrescription(data, workout, end + 1);
  const exercises: ExerciseOutcome[] = [];
  const seen = new Set<Id>();
  for (const e of workout.exercises) {
    const sets = done(e);
    if (sets.length === 0) continue;
    const def = getExercise(e.exerciseId, custom);
    const tracking = def?.tracking ?? "weight_reps";
    const best = bestSet(sets, tracking)!;
    const hits = sets.map((s) => setHitTarget(s, tracking)).filter((h): h is boolean => h != null);
    const prev = previousPerformance(data.workouts.filter((w) => w.startedAt < workout.startedAt), e.exerciseId, workout.id);
    const prevBest = prev ? bestSet(prev.sets, tracking) : null;
    const cmp = prevBest ? compareScore(setScore(best, tracking), setScore(prevBest, tracking), tracking) : null;
    exercises.push({
      workoutExerciseId: e.id,
      exerciseId: e.exerciseId,
      tracking,
      role: e.role ?? null,
      sets: sets.length,
      best,
      e1rmKg: tracking === "weight_reps" || best.massKg > 0 ? performedE1rm(best) : 0,
      targets: { hit: hits.filter(Boolean).length, total: hits.length },
      vsLast: cmp == null ? null : cmp > 0 ? "better" : cmp < 0 ? "worse" : "same",
      // One step per exercise, on its first appearance in the session.
      next: seen.has(e.exerciseId) ? null : nextStep(e, next.get(e.exerciseId), tracking),
      record: seen.has(e.exerciseId) ? null : (records.find((r) => r.exerciseId === e.exerciseId) ?? null),
    });
    seen.add(e.exerciseId);
  }
  if (exercises.length === 0) return null;
  const vol = sessionVolume(workout, custom);
  const prev = previousSameSession(data.workouts, workout);
  const wk = weekVolume(data, startOfIsoWeek(workout.startedAt), end);
  const program = workout.programId ? data.programs.find((p) => p.id === workout.programId && isLive(p)) : undefined;
  return {
    durationS: Math.max(0, (end - workout.startedAt) / 1000),
    workingSets: exercises.reduce((a, x) => a + x.sets, 0),
    hardSets: vol.hardSets,
    volumeKg: workoutVolumeKg(workout, custom),
    targets: exercises.reduce((a, x) => ({ hit: a.hit + x.targets.hit, total: a.total + x.targets.total }), { hit: 0, total: 0 }),
    exercises,
    skippedExercises: workout.exercises.filter((e) => done(e).length === 0).length,
    records,
    previous: prev
      ? { workoutId: prev.id, at: prev.startedAt, volumeKg: workoutVolumeKg(prev, custom), workingSets: prev.exercises.reduce((a, e) => a + done(e).length, 0) }
      : null,
    week: { hardSets: wk.hardSets, plannedHardSets: program && program.days.length > 0 ? weeklyVolume(program, custom).hardSets : null, sessions: wk.sessions },
  };
}
