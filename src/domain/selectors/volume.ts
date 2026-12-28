/**
 * Logged training volume — what was actually done, per session and per ISO week, against the
 * lifter's weekly bands (PROGRAMMING.md "Volume tracking"). Plain serialisable objects for the
 * Volume view, the coach context and the MCP tools.
 *
 * Conventions
 *  - Only completed working sets of live, completed strength workouts count.
 *  - A logged set is a hard set when its RIR is 4 or less, or unknown (most people stop short
 *    of 5+ in reserve only on purpose). The set's own RIR is used, else the exercise's
 *    post-exercise RIR on its last set.
 *  - Hard sets credit 1.0 to each primary and 0.5 to each secondary muscle. Primer (McGill)
 *    and power work are not hard sets (same rule as the plan audit); they still count as
 *    working sets and in the pattern totals.
 *  - `asOf` is inclusive to the end of its minute: screens pass a time rounded down to the minute,
 *    and a session started earlier in that minute (but after the rounded time) still counts.
 *  - Volume load = Σ load × reps in kg. Per-side exercises count both sides (load per hand × 2),
 *    bodyweight exercises count only added external load, holds and carries add nothing (they
 *    are not load × reps). Pounds are a display concern.
 */
import { ALL_MUSCLE_GROUPS, getExercise, loadSides, type CustomLookup } from "../catalog/exercises";
import { completedWorkingSets, isCompletedSession, isLive } from "../records";
import type { ExerciseRole, MovementPattern, MuscleGroup, Program, Timestamp, UserData, Workout, WorkoutExercise } from "../types";
import { MS_PER_DAY, MS_PER_MIN, addDays, addMonths, dayKey, isoWeekKey, startOfDay, startOfIsoWeek, startOfMonth } from "../units";
import { setRirs } from "../engine/e1rm";
import { emphasisForGoal, hardSetCredit } from "../engine/roles";
import { creditSets, volumeTargets, weeklyVolume, zeroMuscles } from "../engine/volume";

/** A logged set is hard at or below this many reps in reserve (§3.1: within ~4 of failure). */
export const HARD_SET_MAX_RIR = 4;

export interface SessionVolume {
  workoutId: string;
  startedAt: Timestamp;
  workingSets: number;
  hardSets: number;
  /** Hard sets per muscle. */
  muscles: Record<MuscleGroup, number>;
  /** Working sets per movement pattern. */
  patterns: Record<MovementPattern, number>;
  volumeLoadKg: number;
  isDeload: boolean;
}

function patternZero(): Record<MovementPattern, number> {
  return { push: 0, pull: 0, hinge: 0, squat: 0, lunge: 0, carry: 0, core: 0, power: 0, isolation: 0, cardio: 0 };
}

function roleOf(e: WorkoutExercise, custom?: CustomLookup): ExerciseRole | null {
  if (e.role) return e.role;
  const def = getExercise(e.exerciseId, custom);
  if (!def) return null;
  if ((def.tags ?? []).includes("mcgill")) return "primer";
  if (def.pattern === "power") return "power";
  return null;
}

/** Volume of one workout. */
export function sessionVolume(workout: Workout, custom?: CustomLookup): SessionVolume {
  const muscles = zeroMuscles();
  const patterns = patternZero();
  let workingSets = 0;
  let hardSets = 0;
  let volumeLoadKg = 0;
  for (const e of workout.exercises) {
    if (e.skipped) continue;
    const def = getExercise(e.exerciseId, custom);
    if (!def) continue;
    const done = completedWorkingSets(e);
    const rirs = setRirs(done, e.rir);
    const role = roleOf(e, custom);
    // Power work counts under Power whatever its lift pattern (a swing is a hinge done for power).
    const pattern: MovementPattern = role === "power" ? "power" : def.pattern;
    done.forEach((s, i) => {
      workingSets++;
      patterns[pattern]++;
      if (def.tracking === "weight_reps" || def.tracking === "bodyweight_reps") volumeLoadKg += s.massKg * (s.reps ?? 0) * loadSides(def);
      const worth = hardSetCredit(def, role);
      if (worth === 0) return;
      const r = rirs[i];
      if (r != null && r > HARD_SET_MAX_RIR) return;
      hardSets += worth;
      creditSets(muscles, def, worth);
    });
  }
  return { workoutId: workout.id, startedAt: workout.startedAt, workingSets, hardSets, muscles, patterns, volumeLoadKg: Math.round(volumeLoadKg * 10) / 10, isDeload: workout.isDeload === true };
}

/** One exercise of a workout so far: what the workout overview shows on its row. */
export interface ExerciseLogged {
  /** Completed sets of every kind, and all sets (warm-ups included), for "2/3 logged". */
  done: number;
  total: number;
  /** Completed working sets. */
  workingSets: number;
  /** Σ load × reps of completed working sets, kg, counted as `sessionVolume` counts it. */
  volumeKg: number;
  /**
   * The best completed working set, or null: the heaviest (most reps, then the longest hold or
   * carry at that load), so a timed or carried exercise names its longest.
   */
  top: { massKg: number; reps: number; durationS: number; distanceM: number } | null;
  /** Every set done (and at least one), or the exercise skipped. */
  finished: boolean;
  skipped: boolean;
}

export function exerciseLogged(e: WorkoutExercise, custom?: CustomLookup): ExerciseLogged {
  const def = getExercise(e.exerciseId, custom);
  const working = completedWorkingSets(e);
  const loaded = def?.tracking === "weight_reps" || def?.tracking === "bodyweight_reps";
  let volumeKg = 0;
  let top: ExerciseLogged["top"] = null;
  for (const s of working) {
    const reps = s.reps ?? 0;
    if (loaded && !e.skipped) volumeKg += s.massKg * reps * loadSides(def);
    const cand = { massKg: s.massKg, reps, durationS: s.durationS ?? 0, distanceM: s.distanceM ?? 0 };
    const better =
      !top ||
      cand.massKg > top.massKg ||
      (cand.massKg === top.massKg && (cand.reps > top.reps || (cand.reps === top.reps && cand.durationS + cand.distanceM > top.durationS + top.distanceM)));
    if (better) top = cand;
  }
  const done = e.sets.filter((s) => s.completedAt).length;
  return {
    done,
    total: e.sets.length,
    workingSets: working.length,
    volumeKg: Math.round(volumeKg * 10) / 10,
    top,
    finished: !!e.skipped || (e.sets.length > 0 && done === e.sets.length),
    skipped: !!e.skipped,
  };
}

/** Exclusive upper bound for "up to `asOf`": the end of `asOf`'s minute (see the conventions). */
export function throughMinute(asOf: Timestamp): Timestamp {
  return Math.floor(asOf / MS_PER_MIN) * MS_PER_MIN + MS_PER_MIN;
}

/** Completed strength sessions in [from, to). */
export function strengthSessionsBetween(workouts: readonly Workout[], from: Timestamp, to: Timestamp): Workout[] {
  return workouts
    .filter((w) => isLive(w) && w.kind === "strength" && isCompletedSession(w) && w.startedAt >= from && w.startedAt < to)
    .sort((a, b) => a.startedAt - b.startedAt);
}

export type VolumeStatus = "excluded" | "below" | "in" | "above";

export interface WeekVolume {
  /** ISO week key, e.g. "2026-W48". */
  week: string;
  start: Timestamp;
  /** Exclusive end (next Monday 00:00 local). */
  end: Timestamp;
  sessions: number;
  workingSets: number;
  hardSets: number;
  volumeLoadKg: number;
  /** True when any session that week was a deload session. */
  deload: boolean;
  muscles: Array<{ muscle: MuscleGroup; sets: number; min: number; max: number; status: VolumeStatus }>;
  patterns: Record<MovementPattern, number>;
  /** Per-session breakdown, oldest first. */
  sessionsDetail: SessionVolume[];
}

export interface LoggedVolume {
  asOf: Timestamp;
  /** Oldest first; the last entry is the week containing `asOf` (in progress). */
  weeks: WeekVolume[];
}

type VolumeData = Pick<UserData, "workouts" | "customExercises" | "profile" | "preferences">;

function bandsFor(data: VolumeData) {
  const goal = data.profile?.goal ?? "general_fitness";
  return volumeTargets({
    goal,
    experience: data.profile?.experience ?? "beginner",
    emphasis: data.preferences?.emphasis ?? emphasisForGoal(goal),
    focusMuscles: data.preferences?.focusMuscles ?? [],
    excludeMuscles: data.preferences?.excludeMuscles ?? [],
  });
}

/** Logged volume for one calendar week starting at `start` (a Monday). */
export function weekVolume(data: VolumeData, start: Timestamp, asOf?: Timestamp): WeekVolume {
  const end = addDays(start, 7);
  const sessions = strengthSessionsBetween(data.workouts, start, asOf == null ? end : Math.min(end, throughMinute(asOf)));
  const detail = sessions.map((w) => sessionVolume(w, data.customExercises));
  const muscles = zeroMuscles();
  const patterns = patternZero();
  for (const s of detail) {
    for (const m of ALL_MUSCLE_GROUPS) muscles[m] += s.muscles[m];
    for (const p of Object.keys(patterns) as MovementPattern[]) patterns[p] += s.patterns[p];
  }
  const bands = bandsFor(data);
  return {
    week: isoWeekKey(start),
    start,
    end,
    sessions: sessions.length,
    workingSets: detail.reduce((a, s) => a + s.workingSets, 0),
    hardSets: detail.reduce((a, s) => a + s.hardSets, 0),
    volumeLoadKg: Math.round(detail.reduce((a, s) => a + s.volumeLoadKg, 0) * 10) / 10,
    deload: detail.some((s) => s.isDeload),
    muscles: ALL_MUSCLE_GROUPS.map((m) => {
      const b = bands[m];
      const sets = Math.round(muscles[m] * 10) / 10;
      const status: VolumeStatus = b.excluded ? "excluded" : sets < b.min ? "below" : sets <= b.max ? "in" : "above";
      return { muscle: m, sets, min: b.min, max: b.max, status };
    }),
    patterns,
    sessionsDetail: detail,
  };
}

export interface LoggedContributor {
  exerciseId: string;
  /** Hard sets logged for the exercise that week. */
  sets: number;
  /** What one set credits the muscle: 1 (drives the lift) or 0.5 (helps), half that in a metcon. */
  credit: number;
  /** sets × credit: the exercise's share of the muscle's weekly hard sets. */
  hardSets: number;
  /** Logged in a metcon (an exercise done both ways in a week has a row for each). */
  metcon?: boolean;
}

/**
 * What fed one muscle's hard sets in a calendar week (`start` a Monday): each logged exercise that
 * credits it, largest share first. Same counting as `weekVolume`, so the shares add up to the
 * muscle's weekly total.
 */
export function loggedContributors(data: VolumeData, start: Timestamp, muscle: MuscleGroup, asOf?: Timestamp): LoggedContributor[] {
  const end = addDays(start, 7);
  const sessions = strengthSessionsBetween(data.workouts, start, asOf == null ? end : Math.min(end, throughMinute(asOf)));
  const by = new Map<string, LoggedContributor>();
  for (const w of sessions) {
    for (const e of w.exercises) {
      if (e.skipped) continue;
      const def = getExercise(e.exerciseId, data.customExercises);
      if (!def) continue;
      const role = roleOf(e, data.customExercises);
      const worth = hardSetCredit(def, role);
      if (worth === 0) continue;
      const one = zeroMuscles();
      creditSets(one, def, worth);
      const credit = one[muscle];
      if (credit <= 0) continue;
      const done = completedWorkingSets(e);
      const rirs = setRirs(done, e.rir);
      const hard = done.filter((_, i) => rirs[i] == null || rirs[i]! <= HARD_SET_MAX_RIR).length;
      if (hard === 0) continue;
      const metcon = role === "metcon";
      const key = metcon ? `${e.exerciseId}|metcon` : e.exerciseId;
      const row = by.get(key) ?? { exerciseId: e.exerciseId, sets: 0, credit, hardSets: 0, ...(metcon ? { metcon } : {}) };
      row.sets += hard;
      row.hardSets = Math.round(row.sets * credit * 100) / 100;
      by.set(key, row);
    }
  }
  return [...by.values()].sort((a, b) => b.hardSets - a.hardSets || a.exerciseId.localeCompare(b.exerciseId));
}

/** Per ISO week: hard sets per muscle against the bands, patterns, sets and volume load. */
export function loggedVolume(data: VolumeData, opts: { asOf: Timestamp; weeks?: number }): LoggedVolume {
  const n = Math.max(1, opts.weeks ?? 1);
  const current = startOfIsoWeek(opts.asOf);
  const weeks: WeekVolume[] = [];
  for (let k = n - 1; k >= 0; k--) weeks.push(weekVolume(data, addDays(current, -7 * k), opts.asOf));
  return { asOf: opts.asOf, weeks };
}

export interface PlannedVsLogged {
  week: string;
  programId: string | null;
  /** Hard sets per muscle the plan prescribes in a full week. */
  planned: Record<MuscleGroup, number>;
  /** Hard sets logged so far this week. */
  logged: Record<MuscleGroup, number>;
  /**
   * What the sessions still to come this week add: the next days of the plan, one per session the
   * lifter is still likely to train this week (days per week minus strength sessions already
   * logged this week, from any program, and never more than the calendar days left).
   */
  remaining: Record<MuscleGroup, number>;
  /** logged + remaining. */
  projected: Record<MuscleGroup, number>;
  totals: { planned: number; logged: number; remaining: number; projected: number };
  /** Program days still to do this week, in order. */
  remainingDayIds: string[];
}

/** Planned sets per muscle from the active program versus what has been logged this week. */
export function plannedVsLogged(data: Pick<UserData, "workouts" | "customExercises" | "profile" | "preferences" | "programs" | "programState">, asOf: Timestamp): PlannedVsLogged {
  const start = startOfIsoWeek(asOf);
  const wk = weekVolume(data, start, asOf);
  const logged = zeroMuscles();
  for (const r of wk.muscles) logged[r.muscle] = r.sets;
  const program: Program | undefined = data.programs.find((p) => p.id === data.programState?.activeProgramId && isLive(p));
  const planned = zeroMuscles();
  const remaining = zeroMuscles();
  const remainingDayIds: string[] = [];
  let plannedTotal = 0;
  let remainingTotal = 0;
  if (program && program.days.length > 0) {
    const wv = weeklyVolume(program, data.customExercises);
    for (const m of ALL_MUSCLE_GROUPS) planned[m] = Math.round(wv.muscles[m] * 10) / 10;
    plannedTotal = wv.hardSets;
    // Every strength session this week counts as done, whichever program (or none) it came from:
    // switching program mid-week does not reset the week.
    const doneSessions = strengthSessionsBetween(data.workouts, start, throughMinute(asOf));
    const perWeek = Math.max(1, program.daysPerWeek || program.days.length);
    const trainedToday = doneSessions.some((w) => dayKey(w.startedAt) === dayKey(asOf));
    const firstDay = trainedToday ? addDays(startOfDay(asOf), 1) : startOfDay(asOf);
    const calendarDaysLeft = Math.max(0, Math.round((addDays(start, 7) - firstDay) / MS_PER_DAY));
    const left = Math.max(0, Math.min(perWeek - doneSessions.length, calendarDaysLeft));
    const next = data.programState?.nextDayIndex ?? 0;
    for (let k = 0; k < left; k++) {
      const idx = (next + k) % program.days.length;
      const day = program.days[idx]!;
      remainingDayIds.push(day.id);
      const one = weeklyVolume({ days: [day] }, data.customExercises);
      for (const m of ALL_MUSCLE_GROUPS) remaining[m] += one.muscles[m];
      remainingTotal += one.hardSets;
    }
  }
  const projected = zeroMuscles();
  for (const m of ALL_MUSCLE_GROUPS) projected[m] = Math.round((logged[m] + remaining[m]) * 10) / 10;
  return {
    week: wk.week,
    programId: program?.id ?? null,
    planned,
    logged,
    remaining,
    projected,
    totals: { planned: plannedTotal, logged: wk.hardSets, remaining: remainingTotal, projected: wk.hardSets + remainingTotal },
    remainingDayIds,
  };
}

// ───────────────────────────── lifted over a range ─────────────────────────────

/** The ranges the Volume screen reads pounds lifted over. */
export type LiftedRange = "week" | "month" | "3m" | "year";

export interface LiftedPeriod {
  range: LiftedRange;
  /** Inclusive start (local midnight). */
  from: Timestamp;
  /** Exclusive end (the end of `asOf`'s minute). */
  to: Timestamp;
  /** Σ load × reps over the range, kg. */
  totalKg: number;
  /** Strength sessions in the range that moved any load. */
  workouts: number;
  /** Each such session, oldest first. */
  sessions: Array<{ workoutId: string; at: Timestamp; kg: number; deload: boolean }>;
  /**
   * How the range is grouped for a chart: by day for the week, by session for a month, by ISO
   * week for 3 months, by calendar month for a year. Buckets are oldest first, contiguous, the last one holding `asOf`
   * (in progress); `kg` is 0 for a bucket with nothing lifted.
   */
  bucket: "day" | "session" | "week" | "month";
  buckets: Array<{ start: Timestamp; end: Timestamp; kg: number }>;
  /**
   * The same span just before, cut at the same point: last week to this weekday and time, the 30
   * days before, the 13 weeks before, the 12 months before. So a part-done period is compared
   * like for like.
   */
  previous: { from: Timestamp; to: Timestamp; totalKg: number; workouts: number };
  /** Percent change from `previous` (rounded), or null when nothing was lifted then. */
  changePct: number | null;
}

/** `ts` moved back one range's length: 7 days, 30 days, 13 weeks, or 12 calendar months. */
function backOneRange(ts: Timestamp, range: LiftedRange): Timestamp {
  if (range === "week") return addDays(ts, -7);
  if (range === "month") return addDays(ts, -30);
  if (range === "3m") return addDays(ts, -13 * 7);
  const d = new Date(ts);
  d.setFullYear(d.getFullYear() - 1);
  return d.getTime();
}

/**
 * Pounds (kilograms) lifted — load × reps, as `sessionVolume` counts it — over this ISO week
 * ("week", Monday to Sunday), the last 30 days ("month"), the last 13 ISO weeks ("3m", this week included) or the last 12 calendar months
 * ("year", this month included), each with the same span just before it for comparison.
 */
export function liftedOver(data: VolumeData, opts: { asOf: Timestamp; range: LiftedRange }): LiftedPeriod {
  const { asOf, range } = opts;
  const to = throughMinute(asOf);
  const today = startOfDay(asOf);
  let from: Timestamp;
  let bucket: LiftedPeriod["bucket"];
  const starts: Timestamp[] = [];
  if (range === "week") {
    from = startOfIsoWeek(asOf);
    bucket = "day";
    for (let i = 0; i < 7; i++) starts.push(addDays(from, i));
  } else if (range === "month") {
    from = addDays(today, -29);
    bucket = "session";
  } else if (range === "3m") {
    const week = startOfIsoWeek(asOf);
    from = addDays(week, -12 * 7);
    bucket = "week";
    for (let i = 0; i < 13; i++) starts.push(addDays(from, i * 7));
  } else {
    from = addMonths(startOfMonth(asOf), -11);
    bucket = "month";
    for (let i = 0; i < 12; i++) starts.push(addMonths(from, i));
  }
  const lifted = (a: Timestamp, b: Timestamp) =>
    strengthSessionsBetween(data.workouts, a, b)
      .map((w) => {
        const v = sessionVolume(w, data.customExercises);
        return { workoutId: w.id, at: w.startedAt, kg: v.volumeLoadKg, deload: v.isDeload };
      })
      .filter((s) => s.kg > 0);
  const sessions = lifted(from, to);
  const round = (n: number) => Math.round(n * 10) / 10;
  const prevFrom = backOneRange(from, range);
  const prevTo = backOneRange(to, range);
  const before = lifted(prevFrom, prevTo);
  const prevKg = round(before.reduce((a, s) => a + s.kg, 0));
  const totalKg = round(sessions.reduce((a, s) => a + s.kg, 0));
  const buckets = starts.map((start, i) => {
    const end = starts[i + 1] ?? (bucket === "day" ? addDays(start, 1) : bucket === "week" ? addDays(start, 7) : addMonths(start, 1));
    return { start, end, kg: round(sessions.filter((s) => s.at >= start && s.at < end).reduce((a, s) => a + s.kg, 0)) };
  });
  return {
    range,
    from,
    to,
    totalKg,
    workouts: sessions.length,
    sessions,
    bucket,
    buckets,
    previous: { from: prevFrom, to: prevTo, totalKg: prevKg, workouts: before.length },
    changePct: prevKg > 0 ? Math.round(((totalKg - prevKg) / prevKg) * 100) : null,
  };
}
