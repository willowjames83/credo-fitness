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
import { alternativesFor, getExercise, isAvailable, type CustomLookup } from "../catalog/exercises";
import type { ExercisePreferences } from "../selectors/exercises";
import { favoriteSuitsSlot, inferRole, suitsRole } from "./roles";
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
      limit: 3,
    }).filter((a) => !isPinned(a.id, opts.custom) && a.tracking === def.tracking && suitsRole(a, role));
    if (alts.length === 0) return base;
    // Cycle through [original's best alternatives]; the original returns after the list.
    const pool = [id, ...alts.map((a) => a.id)];
    const chosen = pool[cycle % pool.length] ?? id;
    if (chosen !== id) used.add(chosen);
    return { ...base, exerciseId: chosen, rotated: chosen !== id };
  });
}
