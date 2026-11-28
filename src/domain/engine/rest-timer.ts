/**
 * Rest-timer math. A timer is a pair of timestamps, never a tick count, so it stays correct
 * when the tab is backgrounded, the phone is locked or the page reloads.
 */
import type { Id, Timestamp } from "../types";

export interface RestTimer {
  startedAt: Timestamp;
  /** When the rest is over. Adjusting the timer moves this. */
  endsAt: Timestamp;
  /** Workout exercise the rest follows (for "Next: …"). */
  exerciseId?: Id | null;
  /** Workout exercise to do next, when known. */
  nextExerciseId?: Id | null;
  /** A superset transition (short rest to the partner). */
  partner?: boolean;
}

/** Common rest lengths offered as presets, seconds. */
export const REST_PRESETS_S = [60, 90, 120, 180] as const;
/** Step for the ± buttons, seconds. */
export const REST_ADJUST_S = 15;

export function startRest(now: Timestamp, durationS: number, extra: Omit<RestTimer, "startedAt" | "endsAt"> = {}): RestTimer {
  return { ...extra, startedAt: now, endsAt: now + Math.max(0, durationS) * 1000 };
}

/** Total length of the rest in seconds (changes when adjusted). */
export function restDurationS(t: RestTimer): number {
  return Math.max(0, Math.round((t.endsAt - t.startedAt) / 1000));
}

/** Whole seconds left, rounded up so "0" means done. */
export function restRemainingS(t: RestTimer, now: Timestamp): number {
  return Math.max(0, Math.ceil((t.endsAt - now) / 1000));
}

/** Fraction of the rest still remaining, 1 → 0. */
export function restFractionLeft(t: RestTimer, now: Timestamp): number {
  const total = t.endsAt - t.startedAt;
  if (total <= 0) return 0;
  return Math.max(0, Math.min(1, (t.endsAt - now) / total));
}

export function isRestDone(t: RestTimer, now: Timestamp): boolean {
  return now >= t.endsAt;
}

/**
 * Add or remove time. Never ends before `now`; extending a finished timer restarts it from
 * now so "+15 s" after the bell gives another 15 s.
 */
export function adjustRest(t: RestTimer, deltaS: number, now: Timestamp): RestTimer {
  if (t.endsAt <= now && deltaS > 0) return { ...t, startedAt: now, endsAt: now + deltaS * 1000 };
  return { ...t, endsAt: Math.max(now, t.endsAt + deltaS * 1000) };
}

/** Restart with a new total length from now (a preset). */
export function setRestLength(t: RestTimer, durationS: number, now: Timestamp): RestTimer {
  return { ...t, startedAt: now, endsAt: now + Math.max(0, durationS) * 1000 };
}

/** Milliseconds until the next whole-second boundary of the countdown (for a tidy display tick). */
export function msToNextSecond(t: RestTimer, now: Timestamp): number {
  const left = t.endsAt - now;
  if (left <= 0) return 1000;
  const rem = left % 1000;
  return rem === 0 ? 1000 : rem;
}

/** "1:30" for a countdown/stopwatch. */
export function formatClock(totalS: number): string {
  const s = Math.max(0, Math.round(totalS));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
