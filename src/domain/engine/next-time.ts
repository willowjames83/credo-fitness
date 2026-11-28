/**
 * "Next time": the engine's next prescription for an exercise, and what it raises. One source for
 * the session summary ("Goes up next time"), Today's "Next time" row and its sheet, the exercise
 * page and the coach, so all of them say what the next session will actually prescribe.
 *
 * The next prescription of a plan lift is the next build (`buildWorkout`, exactly as Start builds
 * it) of the first upcoming program day that has it: the days in the order they come from the
 * program state, with the block week, deload and layoff state as of `asOf`. A lift that is not in
 * the plan gets what adding it by hand would give (`makeWorkoutExercise`).
 */
import { getExercise } from "../catalog/exercises";
import { isLive } from "../records";
import type { Id, MassUnit, Timestamp, TrackingMode, UserData, Workout, WorkoutExercise, WorkoutSet } from "../types";
import { displayMassValue } from "../units";
import { makeWorkoutExercise } from "./logging";
import { buildWorkout, nextSession } from "./session";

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

/** The data the next prescription reads (cardio, mobility and protein play no part). */
export type NextData = Pick<
  UserData,
  "workouts" | "customExercises" | "benchmarkResults" | "programs" | "programState" | "profile" | "preferences" | "gymProfiles" | "exerciseSettings" | "bodyMetrics"
>;

/** Exercise id → its next prescription, built from the upcoming program days. */
export type Upcoming = ReadonlyMap<Id, WorkoutExercise>;

const full = (data: NextData): UserData => ({ cardioSessions: [], mobilitySessions: [], proteinEntries: [], proteinPresets: [], ...data }) as UserData;

/**
 * Every day of the active program built once, in the order they come next (the next day first;
 * days after the cycle wraps in the following week), as of `asOf`. Each exercise maps to its
 * first upcoming appearance. Empty without an active program. Deterministic (local ids).
 */
export function upcomingPrescriptions(data: NextData, asOf: Timestamp): Upcoming {
  const out = new Map<Id, WorkoutExercise>();
  const next = nextSession(data, asOf);
  if (!next) return out;
  const all = full(data);
  const len = next.program.days.length;
  let n = 0;
  const newId = () => `next-${++n}`;
  for (let k = 0; k < len; k++) {
    const i = (next.dayIndex + k) % len;
    const wraps = next.dayIndex + k >= len;
    const built = buildWorkout(all, {
      programDay: next.program.days[i]!,
      program: next.program,
      week: wraps ? next.week + 1 : next.week,
      // The first day is exactly the session Start builds; later ones as the block stands now.
      isDeload: k === 0 ? next.isDeload : undefined,
      now: asOf,
      newId,
    });
    for (const e of built.exercises) if (!out.has(e.exerciseId)) out.set(e.exerciseId, e);
  }
  return out;
}

/** True when the active program has a slot for this exercise (by id or a rung of its ladder). */
export function inActivePlan(data: Pick<UserData, "programs" | "programState" | "customExercises">, exerciseId: Id): boolean {
  const program = data.programs.find((p) => p.id === data.programState?.activeProgramId && isLive(p));
  if (!program) return false;
  const def = getExercise(exerciseId, data.customExercises);
  const family = new Set([exerciseId, ...(def?.ladder ?? [])]);
  return program.days.some((d) => d.exercises.some((e) => family.has(e.exerciseId)));
}

/** True when a workout is a session of the active program (not a one-off or an empty workout). */
export function isActivePlanSession(data: Pick<UserData, "programs" | "programState">, workout: Pick<Workout, "programId">): boolean {
  return !!workout.programId && workout.programId === data.programState?.activeProgramId && data.programs.some((p) => p.id === workout.programId && isLive(p));
}

/**
 * The engine's next prescription for one exercise as of `asOf`: its first upcoming plan day, else
 * what adding it by hand gives, with `target` as the range. Null for an unknown exercise, and for
 * a lift the plan decides (`fromPlan`: last done in a plan session, or the plan has a slot for
 * it) that no upcoming day includes — rotated out for now. Pass `upcoming` when asking for
 * several exercises at once.
 */
export function nextPrescriptionFor(
  data: NextData,
  exerciseId: Id,
  asOf: Timestamp,
  opts: { upcoming?: Upcoming; target?: WorkoutExercise["target"]; bodyMassKg?: number; fromPlan?: boolean } = {},
): WorkoutExercise | null {
  const upcoming = opts.upcoming ?? upcomingPrescriptions(data, asOf);
  const planned = upcoming.get(exerciseId);
  if (planned) return planned;
  if (!getExercise(exerciseId, data.customExercises)) return null;
  if (inActivePlan(data, exerciseId)) {
    // A ladder rung: the plan's slot for the family carries this exercise's progression.
    const def = getExercise(exerciseId, data.customExercises);
    for (const id of def?.ladder ?? []) {
      const rung = upcoming.get(id);
      if (rung) return rung;
    }
    return null;
  }
  if (opts.fromPlan && upcoming.size > 0) return null;
  let n = 0;
  return makeWorkoutExercise(full(data), exerciseId, { now: asOf, newId: () => `next-hand-${++n}`, target: opts.target, bodyMassKg: opts.bodyMassKg });
}

const doneSets = (e: Pick<WorkoutExercise, "sets">) => e.sets.filter((s) => s.kind === "working" && !!s.completedAt);

function amount(set: Pick<WorkoutSet, "reps" | "durationS" | "distanceM" | "targetReps">, tracking: TrackingMode | undefined): number {
  if (set.targetReps != null) return set.targetReps;
  return (tracking === "duration" ? set.durationS : tracking === "carry" ? set.distanceM : set.reps) ?? 0;
}

/**
 * Today's top working set against the engine's next prescription for the same exercise: a load
 * increase wins; at the same load, more reps (seconds, metres) per the working sets' targets.
 * Only increases are returned.
 */
/**
 * A next-time step in one wording everywhere (summary, Today, notes): what goes up, as a signed
 * amount in the lifter's units. "+5 → 135 lb" (a load step and the new load; "/ hand" for per-side loads), "+1 rep a
 * set" (straight sets), "+4 reps" (sets with different targets: the total), "+5 s", "+5 m".
 */
export function describeStep(step: NextStep, unit: MassUnit, perSide?: boolean): string {
  if (step.metric === "load") {
    const d = Math.round((displayMassValue(step.to, unit) - displayMassValue(step.from, unit)) * 10) / 10;
    const to = displayMassValue(step.to, unit);
    return `+${d} → ${Number.isInteger(to) ? to : to.toFixed(1)} ${unit}${perSide ? " / hand" : ""}`;
  }
  const d = step.to - step.from;
  const what = step.metric === "time" ? "s" : step.metric === "distance" ? "m" : d === 1 ? "rep" : "reps";
  return `+${d} ${what}${step.total || step.metric !== "reps" ? "" : " a set"}`;
}

export function nextStep(today: Pick<WorkoutExercise, "sets">, next: Pick<WorkoutExercise, "sets"> | null | undefined, tracking: TrackingMode | undefined): NextStep | null {
  if (!next) return null;
  const sets = doneSets(today);
  const nextFirst = next.sets.find((s) => s.kind === "working");
  if (sets.length === 0 || !nextFirst) return null;
  const topKg = Math.max(...sets.map((s) => s.massKg));
  if (nextFirst.massKg > topKg + 1e-6 && topKg > 0) return { metric: "load", from: topKg, to: nextFirst.massKg };
  if (nextFirst.massKg < topKg - 1e-6) return null;
  const metric: OutcomeMetric = tracking === "duration" ? "time" : tracking === "carry" ? "distance" : "reps";
  const a = today.sets.filter((s) => s.kind === "working").map((s) => amount(s, tracking));
  const b = next.sets.filter((s) => s.kind === "working").map((s) => amount(s, tracking));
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

/** The last completed strength session up to `asOf` that has completed working sets of the exercise. */
function lastWith(workouts: readonly Workout[], exerciseId: Id, asOf: Timestamp): { workout: Workout; exercise: WorkoutExercise } | null {
  let best: { workout: Workout; exercise: WorkoutExercise } | null = null;
  for (const w of workouts) {
    if (!isLive(w) || w.status !== "completed" || w.startedAt > asOf) continue;
    if (best && w.startedAt <= best.workout.startedAt) continue;
    const e = w.exercises.find((x) => x.exerciseId === exerciseId && doneSets(x).length > 0);
    if (e) best = { workout: w, exercise: e };
  }
  return best;
}

export interface NextChange {
  /** The engine's next prescription. */
  next: WorkoutExercise;
  /** What it raises over the last session of the exercise; null when it holds or drops. */
  step: NextStep | null;
  /** The last session of the exercise the step is measured from. */
  from: { workoutId: Id; at: Timestamp };
}

/**
 * The exercise's last session against its next prescription as of `asOf` — the one comparison
 * behind every "next time" on screen. Null without a completed session or a next prescription.
 */
export function nextChangeFor(data: NextData, exerciseId: Id, asOf: Timestamp, opts: { upcoming?: Upcoming } = {}): NextChange | null {
  const last = lastWith(data.workouts, exerciseId, asOf);
  if (!last) return null;
  const next = nextPrescriptionFor(data, exerciseId, asOf, {
    upcoming: opts.upcoming,
    target: last.exercise.target,
    bodyMassKg: last.workout.bodyMassKg,
    fromPlan: isActivePlanSession(data, last.workout),
  });
  if (!next) return null;
  const tracking = getExercise(exerciseId, data.customExercises)?.tracking;
  return { next, step: nextStep(last.exercise, next, tracking), from: { workoutId: last.workout.id, at: last.workout.startedAt } };
}
