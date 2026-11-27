/**
 * Timer math for a live, guided cardio session, computed from timestamps only so it stays right
 * when the phone sleeps, the tab is backgrounded or the page reloads: the UI stores a `RunClock`
 * and derives everything from it and the current time.
 *
 * Two clocks run together:
 *  - active time: wall time since the start minus pauses (what the session lasted);
 *  - plan time: active time plus any segments skipped ahead (where the plan is).
 */
import type { Timestamp } from "../types";
import { segmentAt, zoneSecondsFromPlan, type IntervalPlan } from "./protocols";
import type { ZoneSeconds } from "./zones";

export interface RunClock {
  startedAt: Timestamp;
  /** Set while paused. */
  pausedAt: Timestamp | null;
  /** Total milliseconds spent paused before the current pause. */
  pausedMs: number;
  /** Plan seconds skipped, as [fromS, toS) ranges in plan time. */
  skipped: Array<[number, number]>;
}

export function startClock(now: Timestamp): RunClock {
  return { startedAt: now, pausedAt: null, pausedMs: 0, skipped: [] };
}

export function isPaused(clock: RunClock): boolean {
  return clock.pausedAt !== null;
}

/** Seconds of active (unpaused) time. Never negative. */
export function activeElapsedS(clock: RunClock, now: Timestamp): number {
  const end = clock.pausedAt ?? now;
  return Math.max(0, (end - clock.startedAt - clock.pausedMs) / 1000);
}

/** Seconds skipped ahead in the plan. */
export function skippedS(clock: RunClock): number {
  return clock.skipped.reduce((sum, [from, to]) => sum + Math.max(0, to - from), 0);
}

/** Where the plan is: active time plus skipped segments. */
export function planElapsedS(clock: RunClock, now: Timestamp): number {
  return activeElapsedS(clock, now) + skippedS(clock);
}

export function pauseClock(clock: RunClock, now: Timestamp): RunClock {
  return clock.pausedAt !== null ? clock : { ...clock, pausedAt: now };
}

export function resumeClock(clock: RunClock, now: Timestamp): RunClock {
  if (clock.pausedAt === null) return clock;
  return { ...clock, pausedAt: null, pausedMs: clock.pausedMs + Math.max(0, now - clock.pausedAt) };
}

/** Jumps to the start of the next segment. No-op on the last segment or when the plan is done. */
export function skipSegment(clock: RunClock, plan: IntervalPlan, now: Timestamp): RunClock {
  const t = planElapsedS(clock, now);
  const pos = segmentAt(plan, t);
  if (!pos || pos.done || !pos.next) return clock;
  return { ...clock, skipped: [...clock.skipped, [t, pos.next.startS]] };
}

/**
 * Active seconds the session lasted. For a plan that has run to its end, time after the end
 * (the phone asleep, the save sheet left open) is not counted.
 */
export function sessionDurationS(
  clock: RunClock,
  plan: IntervalPlan | null,
  now: Timestamp,
): number {
  const active = activeElapsedS(clock, now);
  if (!plan) return Math.round(active);
  const over = Math.max(0, planElapsedS(clock, now) - plan.totalDurationS);
  return Math.round(Math.max(0, active - over));
}

/** True when the plan has a single open-ended block (Zone 2 or free with no warm-up/cool-down). */
export function isSteadyPlan(plan: IntervalPlan): boolean {
  return plan.segments.length === 1 && plan.segments[0]!.kind === "steady";
}

/**
 * Seconds per zone actually completed: the plan's zones up to the current plan time, minus the
 * skipped ranges. Steady plans keep counting in their target zone past the planned length.
 * Null when the plan has no target zones at all (a free session), so the engine can estimate
 * from heart rate, effort or activity instead.
 */
export function zoneSecondsForRun(
  plan: IntervalPlan,
  clock: RunClock,
  now: Timestamp,
): ZoneSeconds | null {
  if (plan.segments.every((s) => s.targetZone === null)) return null;
  if (isSteadyPlan(plan)) {
    const zones: ZoneSeconds = [0, 0, 0, 0, 0];
    zones[plan.segments[0]!.targetZone! - 1] = Math.round(activeElapsedS(clock, now));
    return zones;
  }
  const t = Math.min(planElapsedS(clock, now), plan.totalDurationS);
  const zones = zoneSecondsFromPlan(plan, t);
  for (const [from, to] of clock.skipped) {
    const upTo = zoneSecondsFromPlan(plan, Math.min(to, t));
    const before = zoneSecondsFromPlan(plan, Math.min(from, t));
    for (let i = 0; i < 5; i++) zones[i] = zones[i]! - (upTo[i]! - before[i]!);
  }
  return zones.map((s) => Math.max(0, Math.round(s))) as ZoneSeconds;
}
