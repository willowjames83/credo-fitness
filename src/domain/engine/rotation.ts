/**
 * Accessory rotation, ported from ios/Credo/Credo/Services/ExerciseRotationEngine.swift.
 * Staples never rotate. Accessories swap to a same-pattern alternative every few weeks, with
 * the period set by `Preferences.variety`:
 *   low    → never rotate (same exercises every week)
 *   medium → every 3 weeks (weeks 1–3 original, 4–6 first alternative, …) — the iOS behaviour
 *   high   → every 2 weeks
 *
 * Favourites dominate: a favourite of the same pattern that shares a primary muscle, is
 * available and is not already in the day takes the slot in any week — even over a staple and
 * regardless of variety — but only a slot whose role suits it (`favoriteSuitsSlot`): a heavy lift
 * never takes a power slot, a power movement never takes a strength slot, and a dumbbell or
 * kettlebell favourite never replaces a barbell, trap-bar or machine main lift. The least recently trained
 * fitting favourite wins. Avoided exercises
 * are never rotated in; an avoided exercise the user put in their own program stays as written.
 */
import { LADDERS, alternativesFor, getExercise, isAvailable, type CustomLookup } from "../catalog/exercises";
import type { ExercisePreferences } from "../selectors/exercises";
import { angleOf, countsAsPull, favoriteSuitsSlot, inferRole, isBracingCore, planeOf, suitsRole } from "./roles";
import type { Equipment, ExerciseDefinition, ExperienceLevel, Id, MuscleGroup, Preferences, ProgramDay } from "../types";

/** The iOS pinned list; every catalogue entry with `staple: true` is also pinned. */
export const PINNED_EXERCISE_IDS: ReadonlySet<Id> = new Set([
  "bench_press",
  "back_squat",
  "deadlift",
  "ohp",
  "front_squat",
  "trap_bar_deadlift",
  "incline_bench",
]);

export function rotationPeriodWeeks(variety: Preferences["variety"]): number | null {
  if (variety === "low") return null;
  return variety === "high" ? 2 : 3;
}

/** 0 for the first period, 1 for the next, … */
export function rotationCycle(week: number, variety: Preferences["variety"]): number {
  const period = rotationPeriodWeeks(variety);
  if (!period) return 0;
  return Math.floor((Math.max(1, week) - 1) / period);
}

export interface ExerciseSlot {
  originalExerciseId: Id;
  exerciseId: Id;
  pinned: boolean;
  rotated: boolean;
  /** The chosen exercise is one of the user's favourites. */
  favorite: boolean;
}

export interface RotationOptions {
  week: number;
  variety: Preferences["variety"];
  /** Available equipment; alternatives must be available. Omit for no filter. */
  equipment?: readonly Equipment[];
  excludeMuscles?: readonly MuscleGroup[];
  maxDifficulty?: ExperienceLevel;
  custom?: CustomLookup;
  exercisePrefs?: ExercisePreferences;
}

export function isPinned(exerciseId: Id, custom?: CustomLookup): boolean {
  return PINNED_EXERCISE_IDS.has(exerciseId) || getExercise(exerciseId, custom)?.staple === true;
}

/** Rough bodyweight used to compare loading steps between exercises (the ratio, not the load, matters). */
const REFERENCE_BODYWEIGHT_KG = 75;

/** Load an exercise carries in total, as a multiple of bodyweight (both hands for per-hand work). */
const capacity = (d: ExerciseDefinition) => d.bodyweightMultiplier * (d.perSide ? 2 : 1);
/** The smallest load step as a share of a typical working load (per hand for per-hand work). */
const stepShare = (d: ExerciseDefinition) => (d.bodyweightMultiplier > 0 ? d.incrementKg / (d.bodyweightMultiplier * REFERENCE_BODYWEIGHT_KG) : 0);

/** Highest position an exercise holds on any bodyweight progression ladder, or -1. */
const highestRung = (id: Id) => Math.max(-1, ...LADDERS.map((l) => l.indexOf(id)));
/** Two exercises on one ladder (moving between them is progression, not rotation). */
const shareLadder = (a: Id, b: Id) => LADDERS.some((l) => l.includes(a) && l.includes(b));
/** Glute bridges and hip thrusts: hip extension against a horizontal load, not a deadlift. */
const BRIDGES = new Set<Id>(["hip_thrust", "glute_bridge", "single_leg_glute_bridge", "single_leg_hip_thrust", "frog_pump"]);
/** The steepest load step a rotation may move to, as a share of a typical working load (unless the original is as coarse). */
const MAX_STEP_SHARE = 0.2;

/** Core work by what it resists: rotation, extension, or neither (flexion, lifts). */
const coreFunction = (d: ExerciseDefinition) => ((d.tags ?? []).includes("anti_rotation") ? "anti_rotation" : isBracingCore(d) ? "anti_extension" : "other");

/** Front-delt raises are not side-delt raises, though the catalogue files both under shoulders. */
const FRONT_DELT = new Set<Id>(["front_raise"]);

/**
 * Whether `alt` is a real alternative for `original` in a rotation (PROGRAMMING.md §3.3,
 * "Rotation"): a sideways move a coach would make, never a progression or a different job.
 *
 *  - The same job: movement (scapular isolation counts as pulling), plane, lead muscle, compound
 *    or isolation, one side or both, and for core work what it resists. A row is not a
 *    pulldown, a hip thrust is not an RDL, a lateral raise is not a rear-delt fly, a Pallof press
 *    is not a crunch, and single-leg work stays single-leg (the week's single-leg requirement).
 *  - Never a progression: no move along a bodyweight ladder (push-up → decline push-up is the
 *    progression engine's call, made when the reps are at the top of the range), and never into a
 *    ladder's third rung or later from outside it (Nordic curls, pistols, archer push-ups, weighted
 *    pull-ups are earned by progression, not handed out by the calendar). Difficulty is capped at
 *    the lifter's level by the caller.
 *  - Loadable like the original: similar load capacity (a 150 kg leg press does not become a
 *    one-dumbbell goblet squat; a barbell row does not become a renegade row) and load steps no
 *    coarser than the original's (a 2 kg dumbbell press does not become a 4 kg kettlebell press).
 */
export function rotationFits(original: ExerciseDefinition, alt: ExerciseDefinition): boolean {
  const group = (d: ExerciseDefinition) => (countsAsPull(d) ? "pull" : d.pattern);
  if (group(original) !== group(alt) || planeOf(original) !== planeOf(alt)) return false;
  if (original.primaryMuscles[0] !== alt.primaryMuscles[0] || original.compound !== alt.compound) return false;
  const uni = (d: ExerciseDefinition) => (d.tags ?? []).includes("unilateral");
  if (uni(original) !== uni(alt)) return false;
  if (original.pattern === "core" && coreFunction(original) !== coreFunction(alt)) return false;
  // Anti-rotation work is its own job: a renegade row is a plank that rows, not a dumbbell row.
  if ((original.tags ?? []).includes("anti_rotation") !== (alt.tags ?? []).includes("anti_rotation")) return false;
  if (FRONT_DELT.has(original.id) !== FRONT_DELT.has(alt.id) || BRIDGES.has(original.id) !== BRIDGES.has(alt.id)) return false;
  if (angleOf(original) !== angleOf(alt)) return false;
  if (shareLadder(original.id, alt.id) || highestRung(alt.id) >= 2) return false;
  // A band is a lighter tool: a chin-up does not become a band pulldown.
  if (alt.equipment.includes("bands") && !original.equipment.includes("bands")) return false;
  if (original.tracking === "weight_reps" && alt.tracking === "weight_reps") {
    if (capacity(alt) < 0.5 * capacity(original)) return false;
    if (stepShare(alt) > Math.max(MAX_STEP_SHARE, 1.5 * stepShare(original))) return false;
  }
  return true;
}

/** Choose the exercise for every slot of a program day this week. Deterministic. */
export function rotateExercises(day: ProgramDay, opts: RotationOptions): ExerciseSlot[] {
  const cycle = rotationCycle(opts.week, opts.variety);
  const used = new Set(day.exercises.map((e) => e.exerciseId));
  const avoid = new Set(opts.exercisePrefs?.avoid ?? []);
  const favIds = (opts.exercisePrefs?.favorites ?? []).filter((f) => !avoid.has(f));
  const favSet = new Set(favIds);
  const lastUsed = opts.exercisePrefs?.lastUsed;
  const favorites = favIds.map((f) => getExercise(f, opts.custom)).filter((d): d is ExerciseDefinition => !!d);
  return day.exercises.map((pe, index) => {
    const id = pe.exerciseId;
    const role = pe.role ?? inferRole(day.exercises, index, opts.custom);
    const base = { originalExerciseId: id, exerciseId: id, pinned: false, rotated: false, favorite: favSet.has(id) };
    if (base.favorite) return { ...base, pinned: isPinned(id, opts.custom) };
    // A metcon's movements are the race stations: they stay.
    if (role === "metcon") return { ...base, pinned: true };
    const def0 = getExercise(id, opts.custom);
    if (def0) {
      const fav = favorites
        .filter(
          (f) =>
            !used.has(f.id) &&
            f.pattern === def0.pattern &&
            favoriteSuitsSlot(f, def0, role) &&
            f.primaryMuscles.some((m) => def0.primaryMuscles.includes(m)) &&
            (!opts.equipment || isAvailable(f, opts.equipment)) &&
            !f.primaryMuscles.some((m) => (opts.excludeMuscles ?? []).includes(m)),
        )
        .sort((a, b) => (lastUsed?.get(a.id) ?? -1) - (lastUsed?.get(b.id) ?? -1) || favIds.indexOf(a.id) - favIds.indexOf(b.id))[0];
      if (fav) {
        used.add(fav.id);
        return { ...base, exerciseId: fav.id, rotated: true, favorite: true };
      }
    }
    if (isPinned(id, opts.custom)) return { ...base, pinned: true };
    if (cycle === 0) return base;
    const def = getExercise(id, opts.custom);
    if (!def) return base;
    const alts = alternativesFor(def, {
      equipment: opts.equipment,
      exclude: [...used],
      excludeMuscles: opts.excludeMuscles,
      maxDifficulty: opts.maxDifficulty,
      custom: opts.custom,
      avoid: [...avoid],
    })
      .filter((a) => !isPinned(a.id, opts.custom) && a.tracking === def.tracking && suitsRole(a, role) && rotationFits(def, a))
      .slice(0, 3);
    if (alts.length === 0) return base;
    // Cycle through [original's best alternatives]; the original returns after the list.
    const pool = [id, ...alts.map((a) => a.id)];
    const chosen = pool[cycle % pool.length] ?? id;
    if (chosen !== id) used.add(chosen);
    return { ...base, exerciseId: chosen, rotated: chosen !== id };
  });
}
