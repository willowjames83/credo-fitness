/**
 * Score history, recomputed from the logged records at the end of each ISO week. Nothing is
 * snapshotted, so history always reflects the current data (edits and deletes included).
 */
import { computeScores } from "../scoring/credo";
import type { Pillar, Timestamp, UserData } from "../types";
import { addDays, endOfIsoWeek, startOfIsoWeek } from "../units";

export interface ScorePoint {
  /** Monday 00:00 of the week. */
  weekStart: Timestamp;
  /** The moment scored: the week's last millisecond, or `asOf` for the current week. */
  asOf: Timestamp;
  credo: number | null;
  strength: number | null;
  cardio: number | null;
  stability: number | null;
  nutrition: number | null;
}

/**
 * One point per week for the last `weeks` ISO weeks, oldest first; the last point is the
 * current week scored at `asOf`. Each point only sees records up to its own time.
 */
export function scoreHistory(data: UserData, opts: { weeks: number; asOf: Timestamp }): ScorePoint[] {
  const weeks = Math.max(1, Math.floor(opts.weeks));
  const current = startOfIsoWeek(opts.asOf);
  const points: ScorePoint[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const weekStart = startOfIsoWeek(addDays(current, -7 * i));
    const at = i === 0 ? opts.asOf : endOfIsoWeek(weekStart);
    const s = computeScores(data, at);
    points.push({
      weekStart,
      asOf: at,
      credo: s.credo,
      strength: s.pillars.strength.score,
      cardio: s.pillars.cardio.score,
      stability: s.pillars.stability.score,
      nutrition: s.pillars.nutrition.score,
    });
  }
  return points;
}

export type ScoreDelta = Record<"credo" | Pillar, number | null>;

/** Change since the same moment one week earlier; null where either side is unscored. */
export function weekOverWeekDelta(data: UserData, asOf: Timestamp): ScoreDelta {
  const now = computeScores(data, asOf);
  const before = computeScores(data, addDays(asOf, -7));
  const d = (a: number | null, b: number | null) => (a == null || b == null ? null : a - b);
  return {
    credo: d(now.credo, before.credo),
    strength: d(now.pillars.strength.score, before.pillars.strength.score),
    cardio: d(now.pillars.cardio.score, before.pillars.cardio.score),
    stability: d(now.pillars.stability.score, before.pillars.stability.score),
    nutrition: d(now.pillars.nutrition.score, before.pillars.nutrition.score),
  };
}
