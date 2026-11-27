/**
 * Protein pacing and the 7-day view. Protein only: no calories, carbs or fat.
 */
import { PROTEIN_STREAK_THRESHOLD } from "../selectors/activity";
import type { DayKey, ProteinEntry, Timestamp } from "../types";
import { addDaysToKey, dayKey, parseDayKey } from "../units";
import { proteinByDay } from "./targets";

/** The eating day used for pacing: a steady intake from 07:00 to 21:00 local time. */
export const PACING_WINDOW = { startHour: 7, endHour: 21 } as const;

export type PacingState = "early" | "ahead" | "on_pace" | "behind" | "done" | "late";

export interface Pacing {
  state: PacingState;
  /** Grams a steady pace would have reached by now. */
  expectedG: number;
  /** Grams still to go for the day (0 once the target is hit). */
  remainingG: number;
  /** One short, plain sentence. */
  message: string;
}

/** Fraction of the eating window elapsed at `now` (0 before 07:00, 1 after 21:00). */
export function dayFractionElapsed(now: Timestamp): number {
  const d = new Date(now);
  const hours = d.getHours() + d.getMinutes() / 60;
  const { startHour, endHour } = PACING_WINDOW;
  return Math.min(1, Math.max(0, (hours - startHour) / (endHour - startHour)));
}

/**
 * Where today's protein stands against a steady pace through the day. Within 10% of the target
 * (or 10 g, whichever is larger) counts as on pace, so the hint does not nag.
 */
export function proteinPacing(eatenG: number, targetG: number, now: Timestamp): Pacing {
  const remainingG = Math.max(0, Math.round(targetG - eatenG));
  if (!(targetG > 0)) return { state: "on_pace", expectedG: 0, remainingG: 0, message: "" };
  if (eatenG >= targetG) {
    return { state: "done", expectedG: targetG, remainingG: 0, message: "Target hit for today." };
  }
  const fraction = dayFractionElapsed(now);
  const expectedG = Math.round(targetG * fraction);
  const slack = Math.max(10, targetG * 0.1);
  if (fraction <= 0) {
    return {
      state: "early",
      expectedG: 0,
      remainingG,
      message: "A protein-rich breakfast makes the rest of the day easy.",
    };
  }
  if (fraction >= 1) {
    return {
      state: "late",
      expectedG,
      remainingG,
      message:
        remainingG <= 30
          ? `A ${remainingG} g snack before bed would close it.`
          : "Late in the day. Log what you ate, and pick it up tomorrow.",
    };
  }
  if (eatenG > expectedG + slack) {
    return { state: "ahead", expectedG, remainingG, message: "Ahead of pace. Nicely done." };
  }
  if (eatenG >= expectedG - slack) {
    return { state: "on_pace", expectedG, remainingG, message: "On pace for the day." };
  }
  const behind = Math.round(expectedG - eatenG);
  return {
    state: "behind",
    expectedG,
    remainingG,
    message: `About ${behind} g behind a steady pace. Make the next meal protein-first.`,
  };
}

export interface ProteinWeekDay {
  day: DayKey;
  grams: number;
  /** At least 90% of the target (the same threshold as the protein streak). */
  hit: boolean;
}

export interface ProteinWeek {
  days: ProteinWeekDay[];
  /** Days at ≥ 90% of target. */
  daysHit: number;
  /** Days with anything logged. */
  daysLogged: number;
  /** Average grams on logged days, rounded; null when nothing was logged. */
  averageG: number | null;
}

/** The seven days ending on `endDay` (oldest first). */
export function proteinWeek(
  entries: readonly ProteinEntry[],
  endDay: DayKey,
  targetG: number,
): ProteinWeek {
  const byDay = proteinByDay(entries);
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = addDaysToKey(endDay, i - 6);
    const grams = Math.round(byDay.get(day) ?? 0);
    return { day, grams, hit: targetG > 0 && grams >= targetG * PROTEIN_STREAK_THRESHOLD };
  });
  const logged = days.filter((d) => d.grams > 0);
  return {
    days,
    daysHit: days.filter((d) => d.hit).length,
    daysLogged: logged.length,
    averageG: logged.length
      ? Math.round(logged.reduce((a, d) => a + d.grams, 0) / logged.length)
      : null,
  };
}

/** When an entry added for `day` is stamped: now for today, else midday of that day. */
export function loggedAtFor(day: DayKey, now: Timestamp): Timestamp {
  if (day === dayKey(now)) return now;
  return parseDayKey(day) + 12 * 3_600_000;
}
