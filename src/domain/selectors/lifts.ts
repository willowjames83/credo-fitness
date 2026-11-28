/**
 * Lift progress: what a lifter wants to know between sessions — is each lift going up?
 *
 * Every number here is computed from the sets the lifter actually performed, in the lift's one
 * measure (`liftMeasure`):
 *
 * - Loaded compound lifts by the *performed* e1RM (Epley on load × reps done, no credit for
 *   reported reps in reserve), the same number records are judged on. The engine's RIR-aware
 *   estimate stays inside prescriptions.
 * - Power work by the heaviest load moved for the prescribed reps; isolation work by its best set
 *   (ranked by performed e1RM so more load or more reps both count, but always shown as the set).
 * - Bodyweight lifts by their most reps in a set, holds by their longest hold, carries by their
 *   longest carry.
 *
 * The level ("now"): a lift's level at a session is the best of its last three non-deload
 * sessions within six weeks. One bad day cannot pull it down, a deload never sets it, and after a
 * layoff it is only what was done since. The current value is the level at the latest non-deload
 * session; charts draw the same level, so a chart's last point is the headline.
 *
 * The change compares that level with the level at the start of the window (the last session on
 * or before the window's start, else the first session) and says when that was (`since`).
 */
import { getExercise, type CustomLookup } from "../catalog/exercises";
import { inferRole, loadsHeavy } from "../engine/roles";
import { performedE1rm } from "../engine/e1rm";
import { liftMeasure, type LiftMeasure } from "../engine/measure";
import { completedWorkingSetsAsOf, isLive, setTime, workoutsAsOf } from "../records";
import type { Id, Timestamp, UserData, Workout } from "../types";
import { MS_PER_DAY } from "../units";
import { favoriteIds } from "./exercises";

export type LiftMetric = LiftMeasure;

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
  /**
   * The session's value in the lift's measure: kg performed e1RM ("e1rm", and "best_set" for
   * ranking sets), kg load ("load"), reps, seconds or metres.
   */
  value: number;
  /** The set that gave `value`. */
  best: LiftSet;
  /** Every completed working set, in order. */
  sets: LiftSet[];
  /** Part of a deload: lighter by design. */
  deload: boolean;
  /** The lift's level at this session (best of the last three non-deload sessions); null for a deload. */
  level: number | null;
  /** The set behind `level`. */
  levelSet: LiftSet | null;
}

export interface LiftChange {
  /** Now minus then, in the measure's unit ("best_set": kg e1RM; say it by comparing `from` and `to`). */
  value: number;
  /** Fractional change (0.05 = 5%). */
  ratio: number;
  /** Whole weeks between the two levels. */
  weeks: number;
  /** When the session behind the earlier level was done. */
  since: Timestamp;
  /** The sets behind the earlier level and the current one. */
  from: LiftSet;
  to: LiftSet;
}

export interface LiftTrend {
  exerciseId: Id;
  metric: LiftMetric;
  /** Every session with this lift, oldest first. */
  sessions: LiftSession[];
  /** All-time best session (deloads included: a value is a value). */
  best: LiftSession | null;
  /** The level at the latest non-deload session (`LiftSession.level`), else the latest value. */
  current: number | null;
  /** The set behind `current`. */
  currentSet: LiftSet | null;
  /** Change over the window; null until two levels at least two weeks apart exist. */
  change: LiftChange | null;
  lastAt: Timestamp | null;
}

const WEEK = 7 * MS_PER_DAY;
/** A level is the best of this many non-deload sessions… */
export const LEVEL_SESSIONS = 3;
/** …done within this many weeks of each other. */
export const LEVEL_WEEKS = 6;
/** Default window for a change. */
export const LIFT_WINDOW_WEEKS = 12;

/** The number a lift is measured by (see `liftMeasure`). */
export const liftMetric = liftMeasure;

function setValue(s: LiftSet, metric: LiftMetric): number {
  if (metric === "e1rm" || metric === "best_set") return performedE1rm(s);
  if (metric === "load") return s.massKg;
  if (metric === "reps") return s.reps;
  if (metric === "duration") return s.durationS;
  return s.distanceM;
}

function sessionsOf(workouts: readonly Workout[], exerciseId: Id, metric: LiftMetric, asOf: Timestamp): LiftSession[] {
  const out: LiftSession[] = [];
  for (const w of workoutsAsOf(workouts, asOf)) {
    if (w.status !== "completed") continue;
    const sets: LiftSet[] = [];
    // Power work: only sets that reached the prescribed reps count (a crisp set, not a grind).
    const counts: boolean[] = [];
    let last = 0;
    for (const e of w.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      for (const s of completedWorkingSetsAsOf(e, w, asOf)) {
        const reps = s.reps ?? 0;
        sets.push({ massKg: s.massKg, reps, durationS: s.durationS ?? 0, distanceM: s.distanceM ?? 0 });
        counts.push(metric !== "load" || reps >= (s.targetReps ?? e.target.repMin));
        last = Math.max(last, setTime(s, w));
      }
    }
    if (sets.length === 0) continue;
    let best: LiftSet | null = null;
    let value = 0;
    for (let i = 0; i < sets.length; i++) {
      if (!counts[i]) continue;
      const s = sets[i]!;
      const v = setValue(s, metric);
      // Ties go to the heavier set, then the longer one.
      if (!best || v > value || (v === value && (s.massKg > best.massKg || (s.massKg === best.massKg && s.reps > best.reps)))) {
        best = s;
        value = v;
      }
    }
    if (!best || !(value > 0)) continue;
    out.push({ workoutId: w.id, at: last, value, best, sets, deload: !!w.isDeload, level: null, levelSet: null });
  }
  // Levels: the best of the last LEVEL_SESSIONS non-deload sessions within LEVEL_WEEKS.
  const live: LiftSession[] = [];
  for (const s of out) {
    if (s.deload) continue;
    live.push(s);
    let top = s;
    for (let k = live.length - 2; k >= Math.max(0, live.length - LEVEL_SESSIONS); k--) {
      const p = live[k]!;
      if (p.at < s.at - LEVEL_WEEKS * WEEK) break;
      if (p.value > top.value) top = p;
    }
    s.level = top.value;
    s.levelSet = top.best;
  }
  return out;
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
  const metric = liftMeasure(getExercise(exerciseId, opts.custom));
  const sessions = sessionsOf(workouts, exerciseId, metric, asOf);
  const best = sessions.reduce<LiftSession | null>((a, s) => (!a || s.value > a.value ? s : a), null);
  const lastAt = sessions.at(-1)?.at ?? null;
  const empty = { exerciseId, metric, sessions, best, change: null, lastAt };
  if (lastAt == null) return { ...empty, current: null, currentSet: null };
  const live = sessions.filter((s) => !s.deload);
  const now = live.at(-1);
  // Only deloads so far: the latest is all there is.
  if (!now) return { ...empty, current: sessions.at(-1)!.value, currentSet: sessions.at(-1)!.best };

  const windowStart = now.at - (opts.windowWeeks ?? LIFT_WINDOW_WEEKS) * WEEK;
  // The level the window starts from: the last session on or before its start, else the first.
  const then = live.findLast((s) => s.at <= windowStart + MS_PER_DAY) ?? live[0]!;
  let change: LiftChange | null = null;
  // Two weeks is the least history a change means anything over.
  if (then !== now && now.at - then.at >= 2 * WEEK - MS_PER_DAY && then.level! > 0) {
    change = {
      value: now.level! - then.level!,
      ratio: (now.level! - then.level!) / then.level!,
      weeks: Math.round((now.at - then.at) / WEEK),
      since: then.at,
      from: then.levelSet!,
      to: now.levelSet!,
    };
  }
  return { ...empty, current: now.level, currentSet: now.levelSet, change };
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

/** Headline order of movement patterns: squat, hinge, press, pull, then the rest. */
const PATTERN_ORDER: Record<string, number> = { squat: 0, hinge: 1, push: 2, pull: 3 };
/** A drop smaller than this is noise to a lifter and never leads the list. */
const SMALL_DROP = 0.05;

/**
 * The few lifts worth showing on Progress (default three): lifts trained in the window that are
 * plan main lifts, favourites, or trained at least three times. Within the most important group,
 * a heavy est. 1RM lift (barbell, trap bar or machine) beats a dumbbell or bodyweight one, and
 * one lift per movement comes before a second (a squat, a hinge and a press before two presses);
 * the chosen lifts show in squat, hinge, press, pull order. A lift that slipped by less than 5%
 * goes last rather than leading; a real drop keeps its place.
 */
export function keyLifts(
  data: Pick<UserData, "workouts" | "programs" | "programState" | "customExercises" | "exerciseSettings">,
  asOf: Timestamp,
  opts: { limit?: number; windowWeeks?: number } = {},
): KeyLift[] {
  const limit = opts.limit ?? 3;
  const rank = { plan: 0, favorite: 1, frequent: 2 } as const;
  const candidates = liftsByImportance(data, asOf, opts).filter((l) => l.recentSessions > 0 && (l.reason !== "frequent" || l.recentSessions >= 3));
  const defOf = (l: KeyLift) => getExercise(l.exerciseId, data.customExercises);
  const heavy = (l: KeyLift) => {
    const d = defOf(l);
    return d && l.trend.metric === "e1rm" && loadsHeavy(d) ? 0 : 1;
  };
  const pattern = (l: KeyLift) => PATTERN_ORDER[defOf(l)?.pattern ?? ""] ?? 4;
  // Already sorted by reason, then sessions; a stable sort keeps that inside equal keys.
  const ordered = [...candidates].sort((a, b) => rank[a.reason] - rank[b.reason] || heavy(a) - heavy(b) || pattern(a) - pattern(b));
  const picked: KeyLift[] = [];
  const seen = new Set<string>();
  for (const pass of [0, 1]) {
    for (const l of ordered) {
      if (picked.length >= limit) break;
      if (picked.includes(l)) continue;
      const p = defOf(l)?.pattern ?? l.exerciseId;
      if (pass === 0 && seen.has(p)) continue;
      // The first pass only takes the leading group's lifts; the second fills in order.
      if (pass === 0 && (rank[l.reason] !== rank[ordered[0]!.reason] || heavy(l) !== heavy(ordered[0]!))) continue;
      seen.add(p);
      picked.push(l);
    }
  }
  const slipped = (l: KeyLift) => (l.trend.change && l.trend.change.ratio < 0 && l.trend.change.ratio > -SMALL_DROP ? 1 : 0);
  return picked.sort((a, b) => slipped(a) - slipped(b) || rank[a.reason] - rank[b.reason] || heavy(a) - heavy(b) || pattern(a) - pattern(b));
}
