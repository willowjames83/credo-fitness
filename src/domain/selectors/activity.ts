/**
 * Activity views: streaks, this week's sessions, volume, lifetime totals, favourite exercise,
 * calendar activity by day, and the protein streak.
 */
import { getExercise, loadSides, type CustomLookup } from "../catalog/exercises";
import { currentProteinTargetG, proteinByDay } from "../nutrition/targets";
import { completedWorkingSetsAsOf, isCompletedSession, isLive, workoutsAsOf } from "../records";
import type { DayKey, Id, Timestamp, UserData, Workout } from "../types";
import { addDays, addDaysToKey, dayKey, parseDayKey, startOfIsoWeek } from "../units";
import { exerciseUsage } from "./exercises";

/** Volume of one workout: Σ load × reps over completed working sets (× 2 for per-hand and one-side-at-a-time exercises, `loadSides`). */
export function workoutVolumeKg(w: Workout, custom?: CustomLookup, asOf: Timestamp = Number.POSITIVE_INFINITY): number {
  let v = 0;
  for (const e of w.exercises) {
    const side = loadSides(getExercise(e.exerciseId, custom));
    for (const s of completedWorkingSetsAsOf(e, w, asOf)) v += s.massKg * (s.reps ?? 0) * side;
  }
  return v;
}

function completedSessions(data: Pick<UserData, "workouts">, asOf: Timestamp): Workout[] {
  return workoutsAsOf(data.workouts, asOf).filter(isCompletedSession);
}

/** Days with training (a completed workout or any cardio session), as day keys. */
function trainingDays(data: Pick<UserData, "workouts" | "cardioSessions">, asOf: Timestamp): Set<DayKey> {
  const days = new Set<DayKey>();
  for (const w of completedSessions(data, asOf)) days.add(dayKey(w.startedAt));
  for (const c of data.cardioSessions) if (isLive(c) && c.startedAt <= asOf) days.add(dayKey(c.startedAt));
  return days;
}

/**
 * Consecutive ISO weeks with at least one training session (strength or cardio). The current
 * week extends the streak once it has a session; until then the streak runs to last week.
 */
export function trainingStreakWeeks(data: Pick<UserData, "workouts" | "cardioSessions">, asOf: Timestamp): number {
  const weeks = new Set<number>();
  for (const d of trainingDays(data, asOf)) weeks.add(startOfIsoWeek(parseDayKey(d)));
  let week = startOfIsoWeek(asOf);
  if (!weeks.has(week)) week = addDays(week, -7);
  let n = 0;
  while (weeks.has(week)) {
    n++;
    week = startOfIsoWeek(addDays(week, -3)); // DST-safe step back one week
  }
  return n;
}

export interface WeekSessions {
  strength: number;
  cardio: number;
  mobility: number;
  total: number;
}

/** Sessions in the ISO week containing `asOf`. */
export function sessionsThisWeek(data: Pick<UserData, "workouts" | "cardioSessions" | "mobilitySessions">, asOf: Timestamp): WeekSessions {
  const from = startOfIsoWeek(asOf);
  const inWeek = (t: Timestamp) => t >= from && t <= asOf;
  const strength = completedSessions(data, asOf).filter((w) => inWeek(w.startedAt)).length;
  const cardio = data.cardioSessions.filter((c) => isLive(c) && inWeek(c.startedAt)).length;
  const mobility = data.mobilitySessions.filter((m) => isLive(m) && inWeek(m.startedAt)).length;
  return { strength, cardio, mobility, total: strength + cardio + mobility };
}

/** Tonnage per ISO week for the last `weeks` weeks, oldest first (current week last). Renamed from `weeklyVolume`, which is now the plan volume model in `engine/volume.ts`. */
export function weeklyTonnage(
  data: Pick<UserData, "workouts" | "customExercises">,
  asOf: Timestamp,
  weeks = 8,
): Array<{ weekStart: Timestamp; volumeKg: number; sets: number; sessions: number }> {
  const thisWeek = startOfIsoWeek(asOf);
  const buckets = Array.from({ length: weeks }, (_, i) => ({ weekStart: addDays(thisWeek, -7 * (weeks - 1 - i)), volumeKg: 0, sets: 0, sessions: 0 }));
  for (const w of completedSessions(data, asOf)) {
    const ws = startOfIsoWeek(w.startedAt);
    const b = buckets.find((x) => x.weekStart === ws);
    if (!b) continue;
    b.sessions++;
    b.volumeKg += workoutVolumeKg(w, data.customExercises, asOf);
    b.sets += w.exercises.reduce((a, e) => a + completedWorkingSetsAsOf(e, w, asOf).length, 0);
  }
  return buckets;
}

export interface TotalStats {
  workouts: number;
  sets: number;
  reps: number;
  volumeKg: number;
  /** Strength training time (endedAt − startedAt where known). */
  trainingTimeS: number;
  cardioSessions: number;
  cardioTimeS: number;
  cardioDistanceM: number;
  mobilitySessions: number;
}

export function totalStats(data: Pick<UserData, "workouts" | "cardioSessions" | "mobilitySessions" | "customExercises">, asOf: Timestamp): TotalStats {
  const out: TotalStats = { workouts: 0, sets: 0, reps: 0, volumeKg: 0, trainingTimeS: 0, cardioSessions: 0, cardioTimeS: 0, cardioDistanceM: 0, mobilitySessions: 0 };
  for (const w of completedSessions(data, asOf)) {
    out.workouts++;
    out.volumeKg += workoutVolumeKg(w, data.customExercises, asOf);
    for (const e of w.exercises) {
      const sets = completedWorkingSetsAsOf(e, w, asOf);
      out.sets += sets.length;
      out.reps += sets.reduce((a, s) => a + (s.reps ?? 0), 0);
    }
    if (w.endedAt && w.endedAt > w.startedAt) out.trainingTimeS += (w.endedAt - w.startedAt) / 1000;
  }
  for (const c of data.cardioSessions) {
    if (!isLive(c) || c.startedAt > asOf) continue;
    out.cardioSessions++;
    out.cardioTimeS += c.durationS;
    out.cardioDistanceM += c.distanceM ?? 0;
  }
  out.mobilitySessions = data.mobilitySessions.filter((m) => isLive(m) && m.startedAt <= asOf).length;
  out.trainingTimeS = Math.round(out.trainingTimeS);
  return out;
}

/** The exercise logged in the most sessions (ties: most recent). */
export function favouriteExercise(workouts: readonly Workout[], asOf?: Timestamp): { exerciseId: Id; sessions: number } | null {
  let best: { exerciseId: Id; sessions: number; last: number } | null = null;
  for (const [exerciseId, u] of exerciseUsage(workouts, asOf)) {
    if (!best || u.sessions > best.sessions || (u.sessions === best.sessions && u.lastUsedAt > best.last)) {
      best = { exerciseId, sessions: u.sessions, last: u.lastUsedAt };
    }
  }
  return best ? { exerciseId: best.exerciseId, sessions: best.sessions } : null;
}

export interface DayActivity {
  strength: number;
  cardio: number;
  mobility: number;
  volumeKg: number;
  cardioMinutes: number;
  proteinG: number;
}

/** Activity for every day in [from, to] (inclusive day keys), for the calendar and heat strip. */
export function calendarActivity(
  data: Pick<UserData, "workouts" | "cardioSessions" | "mobilitySessions" | "proteinEntries" | "customExercises">,
  range: { from: DayKey; to: DayKey },
): Record<DayKey, DayActivity> {
  const out: Record<DayKey, DayActivity> = {};
  for (let d = range.from; d <= range.to; d = addDaysToKey(d, 1)) {
    out[d] = { strength: 0, cardio: 0, mobility: 0, volumeKg: 0, cardioMinutes: 0, proteinG: 0 };
  }
  const slot = (t: Timestamp) => out[dayKey(t)];
  for (const w of workoutsAsOf(data.workouts).filter(isCompletedSession)) {
    const s = slot(w.startedAt);
    if (!s) continue;
    s.strength++;
    s.volumeKg += workoutVolumeKg(w, data.customExercises);
  }
  for (const c of data.cardioSessions) {
    const s = isLive(c) ? slot(c.startedAt) : undefined;
    if (!s) continue;
    s.cardio++;
    s.cardioMinutes += Math.round(c.durationS / 60);
  }
  for (const m of data.mobilitySessions) {
    const s = isLive(m) ? slot(m.startedAt) : undefined;
    if (s) s.mobility++;
  }
  for (const [day, g] of proteinByDay(data.proteinEntries)) {
    const s = out[day];
    if (s) s.proteinG = g;
  }
  return out;
}

/** Share of the target that counts as hitting protein for the streak. */
export const PROTEIN_STREAK_THRESHOLD = 0.9;

/**
 * Consecutive days at ≥ 90% of the protein target. Today extends the streak once it is met;
 * until then the streak runs to yesterday.
 */
export function proteinStreakDays(
  data: Pick<UserData, "proteinEntries" | "profile" | "preferences" | "bodyMetrics" | "workouts">,
  asOf: Timestamp,
): number {
  const target = currentProteinTargetG(data, asOf);
  if (!(target > 0)) return 0;
  const byDay = proteinByDay(data.proteinEntries);
  const hit = (d: DayKey) => (byDay.get(d) ?? 0) >= target * PROTEIN_STREAK_THRESHOLD;
  let day = dayKey(asOf);
  if (!hit(day)) day = addDaysToKey(day, -1);
  let n = 0;
  while (hit(day)) {
    n++;
    day = addDaysToKey(day, -1);
  }
  return n;
}
