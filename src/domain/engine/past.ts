/**
 * Logging a session after the fact ("Log a past workout", or "Change date" at Finish). The one
 * rule: a session lives where its times say it does. `moveSessionTo` moves the whole session —
 * its start, its end and every set's completion time — into the window the lifter gives, so
 * records, streaks, weekly volume, block weeks and history, all derived from those times, follow
 * without anything stored. A workout started after the fact is recognisable by its own record:
 * it starts before it was created (`isLoggedAfter`).
 */
import type { Timestamp, Workout } from "../types";

export const MINUTE = 60_000;
/** The shortest and longest session the window accepts, in minutes. */
export const SESSION_MIN_MINUTES = 5;
export const SESSION_MAX_MINUTES = 300;
/** How far back a session may be logged. */
export const PAST_MAX_DAYS = 365;
/** A workout that starts this long before its record was created was logged after the fact. */
const AFTER_THE_FACT_MS = 10 * MINUTE;

export interface SessionWindow {
  startedAt: Timestamp;
  durationMin: number;
}

export type WindowProblem = "future" | "too_short" | "too_long" | "too_old";

/** What is wrong with a window as of `now`, or null when it is fine. */
export function windowProblem(w: SessionWindow, now: Timestamp): WindowProblem | null {
  if (!Number.isFinite(w.durationMin) || w.durationMin < SESSION_MIN_MINUTES) return "too_short";
  if (w.durationMin > SESSION_MAX_MINUTES) return "too_long";
  // A minute of grace for the clock moving while the form is open.
  if (w.startedAt + w.durationMin * MINUTE > now + MINUTE) return "future";
  if (w.startedAt < now - PAST_MAX_DAYS * 24 * 60 * MINUTE) return "too_old";
  return null;
}

/** True when the workout was started after the fact (its start is before its record existed). */
export function isLoggedAfter(w: Pick<Workout, "startedAt" | "createdAt">): boolean {
  return w.startedAt < w.createdAt - AFTER_THE_FACT_MS;
}

/**
 * Move a session into `window`: `startedAt` and `endedAt` become the window's, and every set's
 * completion time keeps its place in the session. The sets' own span (from the start, or from
 * the first set for a session logged after the fact, to the end or the last set) maps onto the
 * window; sets checked off within a minute of each other (a session typed in at once) are spread
 * evenly through it instead. Order is kept; unchecked sets stay unchecked. Pure.
 */
export function moveSessionTo(workout: Workout, window: SessionWindow, updatedAt: Timestamp): Workout {
  const start = window.startedAt;
  const span = window.durationMin * MINUTE;
  const end = start + span;
  const times = workout.exercises.flatMap((e) => e.sets.map((s) => s.completedAt).filter((t): t is number => t != null)).sort((a, b) => a - b);
  const first = times[0];
  const last = times.at(-1);
  let map: (t: number) => number = () => end;
  if (first != null && last != null) {
    const from = isLoggedAfter(workout) || workout.startedAt > first ? first : workout.startedAt;
    const endedAt = workout.endedAt ?? last;
    const to = Math.max(last, endedAt - last <= 6 * 60 * MINUTE ? endedAt : last);
    if (to - from >= MINUTE) {
      map = (t) => Math.round(start + Math.min(1, Math.max(0, (t - from) / (to - from))) * span);
    } else {
      // Typed in at once: spread through the window in the order they were checked off.
      const rank = new Map<number, number>();
      times.forEach((t, i) => {
        if (!rank.has(t)) rank.set(t, i);
      });
      const n = times.length;
      const step = span / (n + 1);
      const seen = new Map<number, number>();
      map = (t) => {
        const k = seen.get(t) ?? 0;
        seen.set(t, k + 1);
        return Math.round(start + step * (rank.get(t)! + k + 1));
      };
    }
  }
  return {
    ...workout,
    startedAt: start,
    endedAt: workout.status === "completed" || workout.endedAt != null ? end : workout.endedAt,
    updatedAt,
    exercises: workout.exercises.map((e) => ({
      ...e,
      sets: e.sets.map((s) => (s.completedAt == null ? s : { ...s, completedAt: map(s.completedAt) })),
    })),
  };
}
