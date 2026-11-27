/**
 * Heart-rate zones and weekly zone minutes.
 *
 * Max HR: the user's override, else Tanaka (208 − 0.7 × age). Zones are % of max HR, matching
 * `cardio/protocols`: Z1 50–60, Z2 60–70, Z3 70–80, Z4 80–90, Z5 90–100.
 */
import { isLive } from "../records";
import type { CardioSession, CardioType, Timestamp } from "../types";
import { MS_PER_DAY, addDays, startOfIsoWeek } from "../units";
import { CARDIO_PROTOCOLS, buildIntervalPlan, zoneSecondsFromPlan, type HrZone } from "./protocols";

export type ZoneSeconds = [number, number, number, number, number];

/** Tanaka et al. (2001). */
export function tanakaMaxHr(age: number): number {
  return Math.round(208 - 0.7 * age);
}

export function maxHeartRate(age: number, override?: number | null): number {
  return override && override > 0 ? Math.round(override) : tanakaMaxHr(age);
}

export const ZONE_FRACTIONS: ReadonlyArray<readonly [number, number]> = [
  [0.5, 0.6],
  [0.6, 0.7],
  [0.7, 0.8],
  [0.8, 0.9],
  [0.9, 1.0],
];

export interface ZoneBoundary {
  zone: HrZone;
  minBpm: number;
  maxBpm: number;
}

export function zoneBoundaries(maxHr: number): ZoneBoundary[] {
  return ZONE_FRACTIONS.map(([lo, hi], i) => ({
    zone: (i + 1) as HrZone,
    minBpm: Math.round(lo * maxHr),
    maxBpm: Math.round(hi * maxHr),
  }));
}

/** Zone (1–5) for a heart rate; below 50% counts as zone 1, above max as zone 5. */
export function zoneForHr(hr: number, maxHr: number): HrZone {
  const f = hr / maxHr;
  for (let i = ZONE_FRACTIONS.length - 1; i >= 0; i--) {
    if (f >= ZONE_FRACTIONS[i]![0]) return (i + 1) as HrZone;
  }
  return 1;
}

/** Session RPE (1–10) → the zone it most likely represents. */
export function zoneForRpe(rpe: number): HrZone {
  if (rpe <= 3) return 1;
  if (rpe <= 5) return 2;
  if (rpe <= 6) return 3;
  if (rpe <= 8) return 4;
  return 5;
}

const EASY_TYPES: ReadonlySet<CardioType> = new Set(["walk", "other"]);

export type ZoneSource = "recorded" | "heart_rate" | "protocol" | "rpe" | "type";

/**
 * Seconds in each zone for a session: recorded zones when present; else all time in the zone
 * of the average heart rate; else the protocol's structure (4×4, intervals, tempo, zone 2);
 * else the session RPE; else the activity type (walks zone 1, everything else zone 2).
 */
export function zoneSecondsFor(session: CardioSession, ctx: { maxHr: number }): { seconds: ZoneSeconds; source: ZoneSource } {
  const dur = Math.max(0, session.durationS);
  const z: ZoneSeconds = [0, 0, 0, 0, 0];
  if (session.zoneSeconds && session.zoneSeconds.some((s) => s > 0)) {
    return { seconds: [...session.zoneSeconds] as ZoneSeconds, source: "recorded" };
  }
  if (session.avgHr && session.avgHr > 0 && ctx.maxHr > 0) {
    z[zoneForHr(session.avgHr, ctx.maxHr) - 1] = dur;
    return { seconds: z, source: "heart_rate" };
  }
  if (session.protocol !== "free") {
    const plan = buildIntervalPlan(session.protocol);
    const fromPlan = zoneSecondsFromPlan(plan, Math.min(dur, plan.totalDurationS));
    const extra = Math.max(0, dur - plan.totalDurationS);
    const main = CARDIO_PROTOCOLS[session.protocol].targetZone ?? 2;
    const steady = session.protocol === "zone2" || session.protocol === "tempo";
    fromPlan[(steady ? main : 2) - 1]! += extra;
    return { seconds: fromPlan, source: "protocol" };
  }
  if (session.rpe && session.rpe > 0) {
    z[zoneForRpe(session.rpe) - 1] = dur;
    return { seconds: z, source: "rpe" };
  }
  z[EASY_TYPES.has(session.type) ? 0 : 1] = dur;
  return { seconds: z, source: "type" };
}

export interface WeekWindow {
  asOf: Timestamp;
  /** "calendar" = the ISO week containing asOf (Mon–Sun); "rolling" = the 7 days ending at asOf. */
  mode?: "calendar" | "rolling";
}

function windowStart(w: WeekWindow): Timestamp {
  return w.mode === "rolling" ? w.asOf - 7 * MS_PER_DAY : startOfIsoWeek(w.asOf);
}

/** Live sessions that started in the window. */
export function sessionsInWindow(sessions: readonly CardioSession[], from: Timestamp, to: Timestamp): CardioSession[] {
  return sessions.filter((s) => isLive(s) && s.startedAt >= from && s.startedAt <= to);
}

/** Minutes per zone over the week. */
export function weeklyZoneMinutes(sessions: readonly CardioSession[], ctx: WeekWindow & { maxHr: number }): ZoneSeconds {
  const out: ZoneSeconds = [0, 0, 0, 0, 0];
  for (const s of sessionsInWindow(sessions, windowStart(ctx), ctx.asOf)) {
    const { seconds } = zoneSecondsFor(s, ctx);
    for (let i = 0; i < 5; i++) out[i]! += seconds[i]! / 60;
  }
  return out;
}

/**
 * Zone 2 minutes this week. By default counts zone 2 and above ("zone 2+", as the iOS cardio
 * score did): harder aerobic work also counts toward the weekly aerobic target. Pass
 * `strict: true` for zone 2 only.
 */
export function weeklyZone2Minutes(
  sessions: readonly CardioSession[],
  ctx: WeekWindow & { maxHr: number; strict?: boolean },
): number {
  const z = weeklyZoneMinutes(sessions, ctx);
  const total = ctx.strict ? z[1] : z[1] + z[2] + z[3] + z[4];
  return Math.round(total);
}

/** Total cardio minutes in the week. */
export function weeklyCardioMinutes(sessions: readonly CardioSession[], ctx: WeekWindow): number {
  return Math.round(sessionsInWindow(sessions, windowStart(ctx), ctx.asOf).reduce((a, s) => a + s.durationS, 0) / 60);
}

/** Session counts for the last `weeks` ISO weeks, oldest first (the current week last). */
export function weeklySessionCounts(sessions: readonly CardioSession[], asOf: Timestamp, weeks: number): number[] {
  const thisWeek = startOfIsoWeek(asOf);
  return Array.from({ length: weeks }, (_, i) => {
    const from = addDays(thisWeek, -7 * (weeks - 1 - i));
    const to = Math.min(asOf, addDays(from, 7) - 1);
    return sessionsInWindow(sessions, from, to).length;
  });
}
