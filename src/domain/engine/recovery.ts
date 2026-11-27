/**
 * Muscle recovery per region, ported from ios/Credo/Credo/Models/MuscleRecovery.swift:
 * base recovery 24–72 h per region, scaled up by volume (sets over ~9 in the last 7 days),
 * primary muscles count full sets and secondary muscles half.
 */
import { getExercise, type CustomLookup } from "../catalog/exercises";
import { completedWorkingSetsAsOf, setTime, workoutsAsOf } from "../records";
import type { MuscleGroup, MuscleRegion, RegionRecovery, Timestamp, Workout } from "../types";
import { MS_PER_HOUR } from "../units";

export const REGIONS: readonly MuscleRegion[] = ["chest", "back", "shoulders", "arms", "legs", "core"];

export const BASE_RECOVERY_HOURS: Readonly<Record<MuscleRegion, number>> = {
  legs: 72,
  back: 48,
  chest: 48,
  shoulders: 36,
  arms: 36,
  core: 24,
};

/** Sets per region the base recovery time assumes. */
export const BASELINE_SETS = 9;
const WINDOW_HOURS = 168;
/** Sets logged within this many hours of a region's last set count as that session's volume. */
const SESSION_SPAN_HOURS = 12;

export function regionOf(muscle: MuscleGroup): MuscleRegion {
  switch (muscle) {
    case "quads":
    case "hamstrings":
    case "glutes":
    case "calves":
      return "legs";
    case "back":
    case "traps":
      return "back";
    case "chest":
      return "chest";
    case "shoulders":
      return "shoulders";
    case "biceps":
    case "triceps":
    case "forearms":
      return "arms";
    case "core":
      return "core";
  }
}

/** Thresholds for the status label. */
export function recoveryStatus(fatigue: number): RegionRecovery["status"] {
  if (fatigue >= 60) return "fatigued";
  if (fatigue > 20) return "recovering";
  return "fresh";
}

export function regionRecovery(
  workouts: readonly Workout[],
  asOf: Timestamp,
  opts: { custom?: CustomLookup } = {},
): RegionRecovery[] {
  const last = new Map<MuscleRegion, Timestamp>();
  const hits: Array<{ region: MuscleRegion; when: Timestamp; count: number }> = [];
  for (const w of workoutsAsOf(workouts, asOf)) {
    for (const ex of w.exercises) {
      const def = getExercise(ex.exerciseId, opts.custom);
      if (!def) continue;
      const done = completedWorkingSetsAsOf(ex, w, asOf);
      if (done.length === 0) continue;
      const when = Math.max(...done.map((s) => setTime(s, w)));
      if ((asOf - when) / MS_PER_HOUR >= WINDOW_HOURS) continue;
      const seen = new Set<MuscleRegion>();
      // Primary first so a region hit as both primary and secondary counts as primary.
      for (const [muscle, primary] of [
        ...def.primaryMuscles.map((m) => [m, true] as const),
        ...def.secondaryMuscles.map((m) => [m, false] as const),
      ]) {
        const region = regionOf(muscle);
        if (seen.has(region)) continue;
        seen.add(region);
        last.set(region, Math.max(last.get(region) ?? 0, when));
        const count = primary ? done.length : Math.max(1, Math.floor(done.length / 2));
        hits.push({ region, when, count });
      }
    }
  }
  // Volume of the latest session that trained each region. (Summing the whole 7-day window,
  // as the iOS original did, made a 3x/week lifter's legs read "fatigued for 10 days".)
  const sets = new Map<MuscleRegion, number>();
  for (const h of hits) {
    const lastAt = last.get(h.region) ?? h.when;
    if (lastAt - h.when <= SESSION_SPAN_HOURS * MS_PER_HOUR) sets.set(h.region, (sets.get(h.region) ?? 0) + h.count);
  }
  return REGIONS.map((region) => {
    const lastTrainedAt = last.get(region) ?? null;
    if (lastTrainedAt == null) return { region, fatigue: 0, status: "fresh", lastTrainedAt: null, readyAt: null };
    const hours = BASE_RECOVERY_HOURS[region] * Math.max(1, (sets.get(region) ?? 0) / BASELINE_SETS);
    const elapsed = (asOf - lastTrainedAt) / MS_PER_HOUR;
    const fatigue = elapsed >= hours ? 0 : Math.min(100, Math.floor((1 - elapsed / hours) * 100));
    return {
      region,
      fatigue,
      status: recoveryStatus(fatigue),
      lastTrainedAt,
      readyAt: lastTrainedAt + hours * MS_PER_HOUR,
    };
  });
}

/** Regions that are fatigued right now (the generator and Today use this). */
export function fatiguedRegions(recovery: readonly RegionRecovery[]): MuscleRegion[] {
  return recovery.filter((r) => r.status === "fatigued").map((r) => r.region);
}
