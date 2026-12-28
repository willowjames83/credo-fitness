/**
 * Muscle recovery per region (PROGRAMMING.md §3.6, "Recovery"), first ported from
 * ios/Credo/Credo/Models/MuscleRecovery.swift and since made to follow the actual stimulus.
 *
 * Each session leaves a region a stimulus in hard-set equivalents: a set counts 1.0 for a region
 * one of the exercise's primary muscles is in and 0.5 for a region it only trains as a secondary
 * muscle; an easy set (more than 4 in reserve) counts half; power work is fast and submaximal
 * (0.5 for its movers, 0.2 for the muscles that brace it); a carry tires its movers a little
 * (0.3: grip and traps) and its stabilisers barely (0.15: the core and shoulders that only hold
 * position); a hinge leaves the back region a quarter set (erectors held isometrically, not the
 * upper back); the McGill primer is a warm-up (0.2). Four hard sets of primary work leave a region
 * fully fatigued (100); less leaves it proportionally less. Fatigue then decays linearly over the
 * region's base recovery time (24–72 h), stretched for volume past ~9 sets. Sessions add up (a
 * Wednesday squat on Monday's tired legs), capped at 100.
 *
 * The first version gave every region an exercise touched the full fatigue of a session: a lower
 * day with kettlebell swings and farmer carries marked shoulders and arms "fatigued" at 96%, and
 * the one-off Auto focus skipped an upper session for it.
 */
import { getExercise, type CustomLookup } from "../catalog/exercises";
import { completedWorkingSetsAsOf, setTime, workoutsAsOf } from "../records";
import type { ExerciseDefinition, ExerciseRole, MuscleGroup, MuscleRegion, RegionRecovery, Timestamp, Workout, WorkoutExercise } from "../types";
import { MS_PER_HOUR } from "../units";
import { METCON_SET_CREDIT, isCardio, isPower } from "./roles";

export const REGIONS: readonly MuscleRegion[] = ["chest", "back", "shoulders", "arms", "legs", "core"];

export const BASE_RECOVERY_HOURS: Readonly<Record<MuscleRegion, number>> = {
  legs: 72,
  back: 48,
  chest: 48,
  shoulders: 36,
  arms: 36,
  core: 24,
};

/** Sets per region the base recovery time assumes (more stretches it). */
export const BASELINE_SETS = 9;
/** Hard sets of primary work that leave a region fully fatigued. */
export const FULL_FATIGUE_SETS = 4;
/** A set with more than this many reps in reserve is easy work (counts half). */
const HARD_RIR = 4;
const WINDOW_HOURS = 168;
/** What a hinge set leaves the back region (erector work, not upper-back fatigue). */
const HINGE_BACK_CREDIT = 0.25;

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

/** How hard an exercise's sets land on its movers and on the muscles that only brace it, by role. */
function roleCredit(def: ExerciseDefinition, role: ExerciseRole | undefined): { primary: number; secondary: number } {
  const r = role ?? (isPower(def) ? "power" : def.pattern === "carry" ? "carry" : (def.tags ?? []).includes("mcgill") ? "primer" : undefined);
  if (r === "primer") return { primary: 0.2, secondary: 0.1 };
  if (r === "power") return { primary: 0.5, secondary: 0.2 };
  // Runs and ergs inside a session tire their movers about as much as a carry does.
  if (r === "carry" || def.pattern === "carry" || isCardio(def)) return { primary: 0.3, secondary: 0.15 };
  // Metcon stations are light and stopped short of failure, like their hard-set credit.
  if (r === "metcon") return { primary: METCON_SET_CREDIT, secondary: METCON_SET_CREDIT / 2 };
  return { primary: 1, secondary: 0.5 };
}

/**
 * Stimulus one exercise leaves each region, in hard-set equivalents: per region the strongest
 * credit among its muscles (a squat is 4 sets for the legs, not 4 for quads plus 2 for glutes).
 */
export function exerciseStimulus(def: ExerciseDefinition, ex: Pick<WorkoutExercise, "role" | "rir">, sets: readonly { rir?: number | null }[]): Map<MuscleRegion, number> {
  const out = new Map<MuscleRegion, number>();
  const credit = roleCredit(def, ex.role ?? undefined);
  const effort = sets.reduce((a, s) => {
    const rir = s.rir ?? ex.rir;
    return a + (rir != null && rir > HARD_RIR ? 0.5 : 1);
  }, 0);
  const per = new Map<MuscleRegion, number>();
  for (const m of def.secondaryMuscles) per.set(regionOf(m), Math.max(per.get(regionOf(m)) ?? 0, credit.secondary));
  for (const m of def.primaryMuscles) per.set(regionOf(m), Math.max(per.get(regionOf(m)) ?? 0, credit.primary));
  // A hinge holds the erectors isometrically; it barely tires the upper back that rows and pull-ups need.
  if (def.pattern === "hinge" && per.has("back")) per.set("back", Math.min(per.get("back")!, HINGE_BACK_CREDIT));
  for (const [region, c] of per) out.set(region, c * effort);
  return out;
}

/** Fatigue a stimulus leaves at the end of the session (0–100). */
export function initialFatigue(stimulus: number): number {
  return Math.min(100, (100 * stimulus) / FULL_FATIGUE_SETS);
}

/** Hours a region needs after a session of this stimulus. */
export function recoveryHours(region: MuscleRegion, stimulus: number): number {
  return BASE_RECOVERY_HOURS[region] * Math.max(1, stimulus / BASELINE_SETS);
}

export function regionRecovery(workouts: readonly Workout[], asOf: Timestamp, opts: { custom?: CustomLookup } = {}): RegionRecovery[] {
  // Per session, per region: the stimulus and when the region was last worked in it.
  const sessions: Array<Map<MuscleRegion, { stimulus: number; when: Timestamp }>> = [];
  for (const w of workoutsAsOf(workouts, asOf)) {
    const regions = new Map<MuscleRegion, { stimulus: number; when: Timestamp }>();
    for (const ex of w.exercises) {
      const def = getExercise(ex.exerciseId, opts.custom);
      if (!def) continue;
      const done = completedWorkingSetsAsOf(ex, w, asOf);
      if (done.length === 0) continue;
      const when = Math.max(...done.map((s) => setTime(s, w)));
      if ((asOf - when) / MS_PER_HOUR >= WINDOW_HOURS) continue;
      for (const [region, s] of exerciseStimulus(def, ex, done)) {
        if (s <= 0) continue;
        const r = regions.get(region);
        regions.set(region, { stimulus: (r?.stimulus ?? 0) + s, when: Math.max(r?.when ?? 0, when) });
      }
    }
    if (regions.size > 0) sessions.push(regions);
  }
  return REGIONS.map((region) => {
    let fatigue = 0;
    let lastTrainedAt: Timestamp | null = null;
    let readyAt: Timestamp | null = null;
    for (const s of sessions) {
      const r = s.get(region);
      if (!r) continue;
      const hours = recoveryHours(region, r.stimulus);
      const elapsed = (asOf - r.when) / MS_PER_HOUR;
      if (elapsed < hours) fatigue += initialFatigue(r.stimulus) * (1 - elapsed / hours);
      lastTrainedAt = Math.max(lastTrainedAt ?? 0, r.when);
      readyAt = Math.max(readyAt ?? 0, r.when + hours * MS_PER_HOUR);
    }
    const f = Math.min(100, Math.floor(fatigue + 1e-9));
    return { region, fatigue: f, status: recoveryStatus(f), lastTrainedAt, readyAt };
  });
}

/** Regions that are fatigued right now (the generator and Today use this). */
export function fatiguedRegions(recovery: readonly RegionRecovery[]): MuscleRegion[] {
  return recovery.filter((r) => r.status === "fatigued").map((r) => r.region);
}
