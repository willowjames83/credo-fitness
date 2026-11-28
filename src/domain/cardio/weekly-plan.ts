/**
 * Weekly cardio plan suggestion: what is left to do this calendar week (Monday–Sunday) to reach
 * the Zone 2 target, plus the one hard VO₂ max session a week the protocols recommend, in plain
 * language ("Two more 45-minute Zone 2 sessions and one Norwegian 4×4 this week.").
 *
 * Zone 2 minutes are zone 2 and above, matching the Cardio Score. A Norwegian 4×4 counts toward
 * them too (its warm-up, work and recoveries are zone 2+), so suggesting one reduces the Zone 2
 * minutes still needed.
 */
import type { CardioProtocol, CardioSession, Timestamp } from "../types";
import { MS_PER_DAY, endOfIsoWeek, startOfDay, startOfIsoWeek } from "../units";
import { buildIntervalPlan, zoneSecondsFromPlan } from "./protocols";
import { sessionsInWindow, weeklyZone2Minutes } from "./zones";

/** Protocols that count as the week's hard (VO₂ max) session. */
export const HARD_PROTOCOLS: ReadonlySet<CardioProtocol> = new Set(["norwegian_4x4", "intervals"]);
/** Default Zone 2 session length suggested. */
export const ZONE2_SESSION_MIN = 45;
/** Shortest and longest Zone 2 session the plan will suggest. */
export const MIN_SUGGESTED_MIN = 20;
export const MAX_SUGGESTED_MIN = 90;

export interface CardioSuggestion {
  protocol: CardioProtocol;
  count: number;
  /** Minutes per session. */
  minutes: number;
}

export interface WeeklyCardioPlan {
  zone2Minutes: number;
  targetMinutes: number;
  remainingMinutes: number;
  /** Sessions logged this calendar week. */
  sessions: number;
  /** Norwegian 4×4 or interval sessions this week. */
  hardSessions: number;
  /** Days left in the week, including today (1 on Sunday). */
  daysLeft: number;
  suggestions: CardioSuggestion[];
  status: "done" | "on_track" | "behind";
  /** One plain-language sentence. */
  headline: string;
}

const WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];
const word = (n: number) => WORDS[n] ?? String(n);
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Zone 2+ minutes a default Norwegian 4×4 contributes. */
export function hardSessionZone2Minutes(): number {
  const z = zoneSecondsFromPlan(buildIntervalPlan("norwegian_4x4"));
  return Math.round((z[1] + z[2] + z[3] + z[4]) / 60);
}

export function weeklyCardioPlan(
  sessions: readonly CardioSession[],
  ctx: { asOf: Timestamp; maxHr: number; targetMinutes: number },
): WeeklyCardioPlan {
  const { asOf, maxHr } = ctx;
  const target = ctx.targetMinutes > 0 ? Math.round(ctx.targetMinutes) : 150;
  const week = sessionsInWindow(sessions, startOfIsoWeek(asOf), asOf);
  const zone2 = weeklyZone2Minutes(sessions, { asOf, maxHr, mode: "calendar" });
  const hard = week.filter((s) => HARD_PROTOCOLS.has(s.protocol)).length;
  const daysLeft = Math.max(
    1,
    Math.round((startOfDay(endOfIsoWeek(asOf)) - startOfDay(asOf)) / MS_PER_DAY) + 1,
  );
  const remaining = Math.max(0, target - zone2);

  const suggestions: CardioSuggestion[] = [];
  const hardMin = hardSessionZone2Minutes();
  let z2Needed = remaining;
  let slots = daysLeft;
  // One hard session a week, unless the last day is better spent on the Zone 2 still needed.
  const wantHard = hard === 0 && (daysLeft > 1 || remaining <= hardMin);
  if (wantHard) {
    suggestions.push({ protocol: "norwegian_4x4", count: 1, minutes: 43 });
    z2Needed = Math.max(0, z2Needed - hardMin);
    slots = Math.max(0, slots - 1);
  }
  if (z2Needed > 0) {
    let count = Math.max(1, Math.ceil(z2Needed / ZONE2_SESSION_MIN));
    let minutes = ZONE2_SESSION_MIN;
    if (slots > 0 && count > slots) {
      count = slots;
      minutes = Math.min(MAX_SUGGESTED_MIN, Math.ceil(z2Needed / count / 5) * 5);
    } else if (count === 1) {
      minutes = Math.min(
        ZONE2_SESSION_MIN,
        Math.max(MIN_SUGGESTED_MIN, Math.ceil(z2Needed / 5) * 5),
      );
    }
    suggestions.unshift({ protocol: "zone2", count, minutes });
  }

  const more = week.length > 0 ? "more " : "";
  let headline: string;
  const z2 = suggestions.find((s) => s.protocol === "zone2");
  if (remaining === 0 && hard > 0) {
    headline = "Target reached for this week. Anything more is a bonus; keep it easy.";
  } else if (remaining === 0) {
    headline = wantHard
      ? "Zone 2 target reached. Add one Norwegian 4×4 to round off the week."
      : "Zone 2 target reached. Anything more is a bonus; keep it easy.";
  } else {
    const parts: string[] = [];
    if (z2) {
      parts.push(
        `${word(z2.count)} ${more}${z2.minutes}-minute Zone 2 session${z2.count === 1 ? "" : "s"}`,
      );
    }
    if (wantHard) parts.push(parts.length > 0 ? "one Norwegian 4×4" : `one ${more}Norwegian 4×4`);
    headline = `${capitalise(parts.join(" and "))} this week.`;
  }

  // On track when the minutes done keep pace with the full days already gone this week.
  const daysGone = 7 - daysLeft;
  const expected = (target * daysGone) / 7;
  const status: WeeklyCardioPlan["status"] =
    remaining === 0 ? "done" : zone2 >= expected * 0.8 ? "on_track" : "behind";

  return {
    zone2Minutes: zone2,
    targetMinutes: target,
    remainingMinutes: remaining,
    sessions: week.length,
    hardSessions: hard,
    daysLeft,
    suggestions,
    status,
    headline,
  };
}
