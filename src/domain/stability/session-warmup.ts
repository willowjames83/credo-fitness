/**
 * Linking warm-ups to the workouts they prepare, and this week's stability practice.
 *
 *  - `warmupInputFor` turns a session's exercises into the patterns and regions the warm-up
 *    generator tailors to.
 *  - `linkableWarmup` finds the warm-up that belongs to a workout starting now: the latest
 *    unlinked warm-up session that ended no more than 45 minutes earlier. The workout screen
 *    calls it when a session starts and then sets `warmupDone` and the session's `workoutId`.
 *  - `stabilityWeek` sums this calendar week's mobility practice.
 */
import { getExercise } from "../catalog/exercises";
import { regionOf } from "../engine/recovery";
import { isLive } from "../records";
import type {
  CustomExercise,
  Id,
  MobilitySession,
  MovementPattern,
  MuscleRegion,
  Timestamp,
} from "../types";
import { MS_PER_MIN, dayKey, startOfIsoWeek } from "../units";
import { patternsToRegions } from "./warmup";

/** A warm-up counts for a workout that starts within this long after it ends. */
export const WARMUP_LINK_WINDOW_MS = 45 * MS_PER_MIN;
/** Starting a workout a moment before tapping "finish" on the warm-up still links it. */
const EARLY_TOLERANCE_MS = 5 * MS_PER_MIN;

export function warmupInputFor(
  exercises: ReadonlyArray<{ exerciseId: Id }>,
  custom?: CustomExercise[],
): { patterns: MovementPattern[]; regions: MuscleRegion[] } {
  const patterns = new Set<MovementPattern>();
  const regions = new Set<MuscleRegion>();
  for (const { exerciseId } of exercises) {
    const def = getExercise(exerciseId, custom);
    if (!def) continue;
    if (def.pattern !== "isolation" && def.pattern !== "cardio") patterns.add(def.pattern);
    for (const m of def.primaryMuscles) regions.add(regionOf(m));
  }
  const patternList = [...patterns];
  for (const r of patternsToRegions(patternList)) regions.add(r);
  return { patterns: patternList, regions: [...regions] };
}

export function warmupEndsAt(session: Pick<MobilitySession, "startedAt" | "durationS">): Timestamp {
  return session.startedAt + Math.max(0, session.durationS) * 1000;
}

/** The latest unlinked warm-up that ended within 45 minutes before `workoutStartedAt`. */
export function linkableWarmup(
  sessions: readonly MobilitySession[],
  workoutStartedAt: Timestamp,
): MobilitySession | null {
  let best: MobilitySession | null = null;
  for (const s of sessions) {
    if (!isLive(s) || s.kind !== "warmup" || s.workoutId) continue;
    const gap = workoutStartedAt - warmupEndsAt(s);
    if (gap < -EARLY_TOLERANCE_MS || gap > WARMUP_LINK_WINDOW_MS) continue;
    if (!best || warmupEndsAt(s) > warmupEndsAt(best)) best = s;
  }
  return best;
}

const BIG_3 = ["mcgill_curlup", "side_plank", "bird_dog"];

export function includesBig3(session: Pick<MobilitySession, "drillIds">): boolean {
  return BIG_3.every((id) => session.drillIds.includes(id));
}

export interface StabilityWeek {
  sessions: number;
  minutes: number;
  /** Days this week with the McGill Big 3 (on its own or inside a warm-up). */
  mcgillDays: number;
  /** Day keys with any practice, for a week strip. */
  days: string[];
}

/** This calendar week's (Monday to `asOf`) mobility, warm-up and balance practice. */
export function stabilityWeek(
  sessions: readonly MobilitySession[],
  asOf: Timestamp,
): StabilityWeek {
  const from = startOfIsoWeek(asOf);
  const week = sessions.filter((s) => isLive(s) && s.startedAt >= from && s.startedAt <= asOf);
  const mcgill = new Set(week.filter(includesBig3).map((s) => dayKey(s.startedAt)));
  return {
    sessions: week.length,
    minutes: Math.round(week.reduce((sum, s) => sum + Math.max(0, s.durationS), 0) / 60),
    mcgillDays: mcgill.size,
    days: [...new Set(week.map((s) => dayKey(s.startedAt)))],
  };
}
