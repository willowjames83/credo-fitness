/**
 * Lift progress: what a lifter wants to know between sessions — is each lift going up?
 *
 * Every number here is computed from the sets the lifter actually performed:
 *
 * - Loaded lifts are measured by the *performed* e1RM (Epley on load × reps done, no credit for
 *   reported reps in reserve), the same number records are judged on, so a lift's best and its
 *   latest record always agree. The engine's RIR-aware estimate stays inside prescriptions.
 * - Bodyweight lifts by their most reps in a set, holds by their longest hold, carries by their
 *   longest carry.
 * - Deload sessions are kept but flagged: they are lighter on purpose, so they never set the
 *   "now" value or the baseline of a change, and charts draw them apart from the trend.
 * - A change compares the best of the last four weeks of training with the best of the first
 *   four weeks of the window, so one bad day or one deload week cannot flip its sign.
 */
import { getExercise, type CustomLookup } from "../catalog/exercises";
import { inferRole } from "../engine/roles";
import { performedE1rm } from "../engine/e1rm";
import { completedWorkingSetsAsOf, isLive, setTime, workoutsAsOf } from "../records";
import type { ExerciseDefinition, Id, Timestamp, UserData, Workout } from "../types";
import { MS_PER_DAY } from "../units";
import { favoriteIds } from "./exercises";

export type LiftMetric = "e1rm" | "reps" | "duration" | "distance";

export interface LiftSet {
  massKg: number;
  reps: number;
  durationS: number;
  distanceM: number;
}

export interface LiftSession {
  workoutId: Id;
  /** When the lift's last set was done. */
  at: Timestamp;
  /** The session's value in the lift's metric (kg e1RM, reps, seconds or metres). */
  value: number;
  /** The set that gave `value`. */
  best: LiftSet;
  /** Every completed working set, in order. */
  sets: LiftSet[];
  /** Part of a deload: lighter by design. */
  deload: boolean;
}

export interface LiftChange {
  /** Now minus then, in the metric's unit. */
  value: number;
  /** Fractional change (0.05 = 5%). */
  ratio: number;
  /** Whole weeks between the two spans' starts. */
  weeks: number;
}

export interface LiftTrend {
  exerciseId: Id;
  metric: LiftMetric;
  /** Every session with this lift, oldest first. */
  sessions: LiftSession[];
  /** All-time best session (deloads included: a value is a value). */
  best: LiftSession | null;
  /** Best non-deload value in the last four weeks of the lift (half the history when shorter), else the latest. */
  current: number | null;
  /** Change over the window; null until there are two spans to compare. */
  change: LiftChange | null;
  lastAt: Timestamp | null;
}

const WEEK = 7 * MS_PER_DAY;
/** Width of the "now" and "then" spans a change compares. */
export const LIFT_SPAN_WEEKS = 4;
/** Default window for a change. */
export const LIFT_WINDOW_WEEKS = 12;

/** The number a lift is measured by. */
export function liftMetric(def: Pick<ExerciseDefinition, "tracking"> | null | undefined): LiftMetric {
  switch (def?.tracking) {
    case "bodyweight_reps":
      return "reps";
    case "duration":
      return "duration";
    case "carry":
      return "distance";
    default:
      return "e1rm";
  }
}

function setValue(s: LiftSet, metric: LiftMetric): number {
  if (metric === "e1rm") return performedE1rm(s);
  if (metric === "reps") return s.reps;
  if (metric === "duration") return s.durationS;
  return s.distanceM;
}

function sessionsOf(workouts: readonly Workout[], exerciseId: Id, metric: LiftMetric, asOf: Timestamp): LiftSession[] {
  const out: LiftSession[] = [];
  for (const w of workoutsAsOf(workouts, asOf)) {
    if (w.status !== "completed") continue;
    const sets: LiftSet[] = [];
    let last = 0;
    for (const e of w.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      for (const s of completedWorkingSetsAsOf(e, w, asOf)) {
        sets.push({ massKg: s.massKg, reps: s.reps ?? 0, durationS: s.durationS ?? 0, distanceM: s.distanceM ?? 0 });
        last = Math.max(last, setTime(s, w));
      }
    }
    if (sets.length === 0) continue;
    let best = sets[0]!;
    let value = setValue(best, metric);
    for (const s of sets) {
      const v = setValue(s, metric);
      // Ties go to the heavier set.
      if (v > value || (v === value && s.massKg > best.massKg)) {
        best = s;
        value = v;
      }
    }
    if (!(value > 0)) continue;
    out.push({ workoutId: w.id, at: last, value, best, sets, deload: !!w.isDeload });
  }
  return out;
}

/** Best non-deload value with `from` < at ≤ `to` (or `from` ≤ at < `to` for a span that starts the window). */
function bestIn(sessions: readonly LiftSession[], from: Timestamp, to: Timestamp, startInclusive = false): number | null {
  let best: number | null = null;
  for (const s of sessions) {
    const inside = startInclusive ? s.at >= from && s.at < to : s.at > from && s.at <= to;
    if (s.deload || !inside) continue;
    if (best == null || s.value > best) best = s.value;
  }
  return best;
}

/**
 * One lift's progress. `windowWeeks` sets how far back a change looks (default 12); a window
 * longer than the history starts at the first session.
 */
export function liftTrend(
  workouts: readonly Workout[],
  exerciseId: Id,
  opts: { asOf?: Timestamp; custom?: CustomLookup; windowWeeks?: number } = {},
): LiftTrend {
  const asOf = opts.asOf ?? Number.POSITIVE_INFINITY;
  const metric = liftMetric(getExercise(exerciseId, opts.custom));
  const sessions = sessionsOf(workouts, exerciseId, metric, asOf);
  const best = sessions.reduce<LiftSession | null>((a, s) => (!a || s.value > a.value ? s : a), null);
  const lastAt = sessions.at(-1)?.at ?? null;
  if (lastAt == null) return { exerciseId, metric, sessions, best: null, current: null, change: null, lastAt };

  const windowStart = Math.max(lastAt - (opts.windowWeeks ?? LIFT_WINDOW_WEEKS) * WEEK, sessions[0]!.at);
  // Four-week spans; with a shorter history each span is half of it, so they never overlap.
  const span = Math.min(LIFT_SPAN_WEEKS * WEEK, (lastAt - windowStart) / 2);
  const latest = sessions.findLast((s) => !s.deload) ?? sessions.at(-1)!;
  const current = bestIn(sessions, lastAt - span, lastAt) ?? latest.value;
  let change: LiftChange | null = null;
  // Two weeks is the least history a change means anything over.
  if (lastAt - windowStart >= 2 * WEEK - MS_PER_DAY) {
    const then = bestIn(sessions, windowStart, windowStart + span, true);
    if (then != null && then > 0) {
      change = { value: current - then, ratio: (current - then) / then, weeks: Math.round((lastAt - windowStart) / WEEK) };
    }
  }
  return { exerciseId, metric, sessions, best, current, change, lastAt };
}

export interface RepBest {
  /** At least this many reps… */
  reps: number;
  /** …with this load, the heaviest ever. */
  massKg: number;
  at: Timestamp;
  workoutId: Id;
}

/**
 * Heaviest load lifted for each rep count the lifter has done (a set of 8 also counts as a 6),
 * lightest-rep first. A rep count is left out when a higher rep count was done at the same
 * load or heavier — that set already says more. Loaded lifts only; deloads included.
 */
export function repBests(sessions: readonly LiftSession[], maxReps = 20): RepBest[] {
  const all: Array<{ massKg: number; reps: number; at: Timestamp; workoutId: Id }> = [];
  for (const s of sessions) for (const x of s.sets) if (x.massKg > 0 && x.reps > 0) all.push({ massKg: x.massKg, reps: x.reps, at: s.at, workoutId: s.workoutId });
  const counts = [...new Set(all.map((x) => Math.min(x.reps, maxReps)))].sort((a, b) => a - b);
  const out: RepBest[] = [];
  for (const r of counts) {
    let best: (typeof all)[number] | null = null;
    // Earliest set wins a tie: that is when the best was first lifted.
    for (const x of all) if (x.reps >= r && (!best || x.massKg > best.massKg + 1e-6)) best = x;
    if (best) out.push({ reps: r, massKg: best.massKg, at: best.at, workoutId: best.workoutId });
  }
  return out.filter((b, i) => !out.slice(i + 1).some((h) => h.massKg >= b.massKg - 1e-6));
}

export interface KeyLift {
  exerciseId: Id;
  /** Why it is a key lift: a main lift in the active plan, a favourite, or simply trained often. */
  reason: "plan" | "favorite" | "frequent";
  /** Sessions in the last `windowWeeks`. */
  recentSessions: number;
  trend: LiftTrend;
}

/** Main lifts of the active program (by role, inferred when the plan does not say). */
export function planMainLifts(data: Pick<UserData, "programs" | "programState" | "customExercises">): Set<Id> {
  const id = data.programState?.activeProgramId;
  const program = id ? data.programs.find((p) => p.id === id && isLive(p)) : undefined;
  const out = new Set<Id>();
  for (const day of program?.days ?? []) {
    day.exercises.forEach((_, i) => {
      if (inferRole(day.exercises, i, data.customExercises) === "main") out.add(day.exercises[i]!.exerciseId);
    });
  }
  return out;
}

/**
 * Every logged lift, most important first: main lifts of the active plan, then favourites,
 * then the rest; within each, the most sessions in the window, then the most recent. Lifts with
 * nothing measurable (no load, reps, time or distance) are left out.
 */
export function liftsByImportance(
  data: Pick<UserData, "workouts" | "programs" | "programState" | "customExercises" | "exerciseSettings">,
  asOf: Timestamp,
  opts: { windowWeeks?: number } = {},
): KeyLift[] {
  const windowWeeks = opts.windowWeeks ?? LIFT_WINDOW_WEEKS;
  const main = planMainLifts(data);
  const favs = new Set(favoriteIds(data));
  const ids = new Set<Id>();
  for (const w of workoutsAsOf(data.workouts, asOf)) {
    if (w.status !== "completed") continue;
    for (const e of w.exercises) if (completedWorkingSetsAsOf(e, w, asOf).length > 0) ids.add(e.exerciseId);
  }
  const since = asOf - windowWeeks * WEEK;
  const rank = { plan: 0, favorite: 1, frequent: 2 } as const;
  const out: KeyLift[] = [];
  for (const exerciseId of ids) {
    if (!getExercise(exerciseId, data.customExercises)) continue;
    const trend = liftTrend(data.workouts, exerciseId, { asOf, custom: data.customExercises, windowWeeks });
    if (trend.sessions.length === 0) continue;
    const reason = main.has(exerciseId) ? "plan" : favs.has(exerciseId) ? "favorite" : "frequent";
    out.push({ exerciseId, reason, recentSessions: trend.sessions.filter((s) => s.at >= since).length, trend });
  }
  return out.sort(
    (a, b) =>
      rank[a.reason] - rank[b.reason] ||
      b.recentSessions - a.recentSessions ||
      (b.trend.lastAt ?? 0) - (a.trend.lastAt ?? 0) ||
      a.exerciseId.localeCompare(b.exerciseId),
  );
}

/**
 * The handful of lifts worth showing on Progress: up to `limit` lifts trained in the window
 * that are plan main lifts, favourites, or trained at least three times.
 */
export function keyLifts(
  data: Pick<UserData, "workouts" | "programs" | "programState" | "customExercises" | "exerciseSettings">,
  asOf: Timestamp,
  opts: { limit?: number; windowWeeks?: number } = {},
): KeyLift[] {
  return liftsByImportance(data, asOf, opts)
    .filter((l) => l.recentSessions > 0 && (l.reason !== "frequent" || l.recentSessions >= 3))
    .slice(0, opts.limit ?? 4);
}
