/**
 * The 7-day protein view and entry timestamps. Protein only: no calories, carbs or fat.
 */
import { PROTEIN_STREAK_THRESHOLD } from "../selectors/activity";
import type { DayKey, ProteinEntry, Timestamp } from "../types";
import { addDaysToKey, dayKey, parseDayKey } from "../units";
import { proteinByDay } from "./targets";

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
