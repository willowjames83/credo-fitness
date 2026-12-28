/**
 * The exercise catalogue. Built-in exercises ship in the bundle; user exercises
 * (`CustomExercise.definition`) have the same shape and can be passed wherever a lookup
 * accepts `custom`.
 */
import type {
  CustomExercise,
  Equipment,
  ExerciseDefinition,
  ExperienceLevel,
  Id,
  MovementPattern,
  MuscleGroup,
  MuscleRegion,
} from "../types";
import { EXTRA_ALIASES } from "./exercise-data/aliases";
import { CORE_AND_CARRY_EXERCISES } from "./exercise-data/core";
import { EXTENDED_EXERCISES } from "./exercise-data/extended";
import { LEG_EXERCISES } from "./exercise-data/legs";
import { PULL_EXERCISES } from "./exercise-data/pull";
import { PUSH_EXERCISES } from "./exercise-data/push";
import { RACE_EXERCISES } from "./exercise-data/race";

/**
 * Bodyweight progression ladders (PROGRAMMING.md §3.4, "reps → load"), ordered easier → harder.
 * Each list is the path an exercise climbs when every set reaches the top of its rep range; an
 * exercise's `ladder` is the first list that contains it. A rung the gym cannot support, or that
 * is two difficulty levels above the lifter, is skipped (see `engine/progression.ts`).
 *
 * Orderings follow common calisthenics progressions: incline → floor → feet-elevated → archer
 * push-ups; machine/band assistance → eccentric-only → full → weighted pull-ups; bench dips
 * before parallel-bar dips; two-leg → split → single-leg box → pistol squats; door-frame → table
 * → bar rows; plank → hollow body; two-leg → single-leg bridges → single-leg hip thrust;
 * slider curls before Nordics.
 */
export const LADDERS: readonly (readonly Id[])[] = [
  ["incline_push_up", "push_up", "decline_push_up", "archer_push_up"],
  ["assisted_pullup", "band_assisted_pullup", "negative_pullup", "pullup", "weighted_pullup"],
  ["assisted_pullup", "band_assisted_pullup", "negative_pullup", "chin_up"],
  ["assisted_pullup", "band_assisted_pullup", "negative_pullup", "neutral_grip_pullup"],
  ["bench_dip", "dip"],
  ["bodyweight_squat", "split_squat", "single_leg_box_squat", "pistol_squat"],
  ["doorway_row", "table_row", "inverted_row"],
  ["plank", "hollow_hold"],
  ["glute_bridge", "single_leg_glute_bridge", "single_leg_hip_thrust"],
  ["band_leg_curl", "slider_leg_curl", "nordic_curl"],
];

function ladderFor(id: Id): Id[] | undefined {
  // Prefer the ladder where the exercise is the destination (chin-up → its own path), else the first.
  const own = LADDERS.find((l) => l[l.length - 1] === id) ?? LADDERS.find((l) => l.includes(id));
  return own ? [...own] : undefined;
}

function withAliases(e: ExerciseDefinition): ExerciseDefinition {
  const extra = EXTRA_ALIASES[e.id] ?? [];
  const aliases = [...new Set([...(e.aliases ?? []), ...extra])];
  const out = aliases.length > 0 ? { ...e, aliases } : { ...e };
  const ladder = ladderFor(e.id);
  if (ladder) out.ladder = ladder;
  return out;
}

export const EXERCISES: readonly ExerciseDefinition[] = [
  ...PUSH_EXERCISES,
  ...PULL_EXERCISES,
  ...LEG_EXERCISES,
  ...CORE_AND_CARRY_EXERCISES,
  ...EXTENDED_EXERCISES,
  ...RACE_EXERCISES,
].map(withAliases);

export const EXERCISE_BY_ID: ReadonlyMap<Id, ExerciseDefinition> = new Map(EXERCISES.map((e) => [e.id, e]));

export const ALL_MUSCLE_GROUPS: readonly MuscleGroup[] = [
  "chest",
  "back",
  "shoulders",
  "biceps",
  "triceps",
  "forearms",
  "traps",
  "core",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
];

export const ALL_PATTERNS: readonly MovementPattern[] = [
  "push",
  "pull",
  "hinge",
  "squat",
  "lunge",
  "carry",
  "core",
  "power",
  "isolation",
  "cardio",
];

export const ALL_EQUIPMENT: readonly Equipment[] = [
  "barbell",
  "dumbbell",
  "kettlebell",
  "cable",
  "machine",
  "bodyweight",
  "bands",
  "pull_up_bar",
  "bench",
  "rack",
  "trap_bar",
  "medicine_ball",
  "rower",
  "bike",
  "ski_erg",
  "sled",
];

/** Equipment presets used by onboarding and tests. `bodyweight` is always implied. */
export const EQUIPMENT_PRESETS = {
  // What most gyms have. A sled and a ski erg are race kit: ticked on their own, or with `race_gym`.
  full_gym: ALL_EQUIPMENT.filter((e) => e !== "sled" && e !== "ski_erg") as readonly Equipment[],
  race_gym: ALL_EQUIPMENT,
  dumbbells_home: ["dumbbell", "bodyweight"] as readonly Equipment[],
  bodyweight_only: ["bodyweight"] as readonly Equipment[],
} as const;

export type CustomLookup = readonly CustomExercise[] | readonly ExerciseDefinition[];

function customDefinitions(custom?: CustomLookup): ExerciseDefinition[] {
  if (!custom) return [];
  return custom
    .map((c) => ("definition" in c ? (c.deletedAt == null ? c.definition : null) : c))
    .filter((d): d is ExerciseDefinition => d != null);
}

/** Built-in first, then custom. Unknown ids return undefined. */
export function getExercise(id: Id, custom?: CustomLookup): ExerciseDefinition | undefined {
  return EXERCISE_BY_ID.get(id) ?? customDefinitions(custom).find((d) => d.id === id);
}

/** Built-in plus live custom definitions. */
export function allExercises(custom?: CustomLookup): ExerciseDefinition[] {
  return [...EXERCISES, ...customDefinitions(custom)];
}

const DIFFICULTY_RANK: Record<ExperienceLevel, number> = { beginner: 0, intermediate: 1, advanced: 2 };

export function difficultyRank(level: ExperienceLevel): number {
  return DIFFICULTY_RANK[level];
}

/** An exercise is available when the gym has every piece of equipment (bodyweight is always available). */
/**
 * How many times a logged load is lifted per set, for volume load: two for a load held in each hand
 * (`perSide`) or worked one side at a time (`unilateral`: a barbell reverse lunge loads each leg
 * with the whole bar), one otherwise.
 */
export function loadSides(def: Pick<ExerciseDefinition, "perSide" | "tags"> | undefined): 1 | 2 {
  return def && (def.perSide || (def.tags ?? []).includes("unilateral")) ? 2 : 1;
}

export function isAvailable(exercise: Pick<ExerciseDefinition, "equipment">, equipment: readonly Equipment[]): boolean {
  return exercise.equipment.every((e) => e === "bodyweight" || equipment.includes(e));
}

export interface ExerciseFilter {
  query?: string;
  muscle?: MuscleGroup | null;
  /** Match on primary muscles only (default) or primary + secondary. */
  includeSecondary?: boolean;
  pattern?: MovementPattern | null;
  /** Only exercises available with this equipment. */
  equipment?: readonly Equipment[] | null;
  /** Only exercises that use this piece of equipment. */
  uses?: Equipment | null;
  maxDifficulty?: ExperienceLevel | null;
  custom?: CustomLookup;
}

function normalise(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Search and filter. Text matches name, aliases and id; every query word must match. Results
 * are ranked: name prefix, then whole-word name match, then alias/other, then alphabetical.
 */
export function searchExercises(filter: ExerciseFilter = {}): ExerciseDefinition[] {
  const words = filter.query ? normalise(filter.query).split(" ").filter(Boolean) : [];
  const q = words.join(" ");
  const max = filter.maxDifficulty ? DIFFICULTY_RANK[filter.maxDifficulty] : 2;
  const scored: Array<{ e: ExerciseDefinition; rank: number }> = [];
  for (const e of allExercises(filter.custom)) {
    if (filter.muscle) {
      const muscles = filter.includeSecondary ? [...e.primaryMuscles, ...e.secondaryMuscles] : e.primaryMuscles;
      if (!muscles.includes(filter.muscle)) continue;
    }
    if (filter.pattern && e.pattern !== filter.pattern) continue;
    if (filter.equipment && !isAvailable(e, filter.equipment)) continue;
    if (filter.uses && !e.equipment.includes(filter.uses)) continue;
    if (DIFFICULTY_RANK[e.difficulty] > max) continue;
    let rank = 3;
    if (words.length > 0) {
      const name = normalise(e.name);
      const hay = [name, ...(e.aliases ?? []).map(normalise), normalise(e.id.replace(/_/g, " "))].join(" | ");
      if (!words.every((w) => hay.includes(w))) continue;
      if (name.startsWith(q)) rank = 0;
      else if (name.split(" ").some((w) => w.startsWith(words[0] ?? ""))) rank = 1;
      else rank = 2;
    }
    scored.push({ e, rank });
  }
  const weight = (e: ExerciseDefinition) => (e.staple ? 0 : e.compound ? 1 : 2);
  return scored
    .sort((a, b) => a.rank - b.rank || weight(a.e) - weight(b.e) || a.e.name.localeCompare(b.e.name))
    .map((s) => s.e);
}

export interface AlternativesOptions {
  /** Available equipment; omitted = no equipment filter. */
  equipment?: readonly Equipment[];
  /** Ids to leave out (e.g. exercises already in the session). */
  exclude?: readonly Id[];
  /** Muscles the user excluded: alternatives that train them as a primary are dropped. */
  excludeMuscles?: readonly MuscleGroup[];
  maxDifficulty?: ExperienceLevel;
  custom?: CustomLookup;
  limit?: number;
  /** Favourite ids: listed first (then by relevance). */
  favorites?: readonly Id[];
  /** Avoided ids: never suggested. */
  avoid?: readonly Id[];
}

/**
 * Same-pattern substitutes that share at least one primary muscle and are available with the
 * given equipment. Favourites come first; then ranked by more shared primary muscles, same
 * tracking mode, same compound flag, closer difficulty, then name. Avoided exercises are dropped.
 */
export function alternativesFor(exercise: ExerciseDefinition, opts: AlternativesOptions = {}): ExerciseDefinition[] {
  const primary = new Set(exercise.primaryMuscles);
  const exclude = new Set([...(opts.exclude ?? []), ...(opts.avoid ?? [])]);
  exclude.add(exercise.id);
  const favorites = new Set(opts.favorites ?? []);
  const max = opts.maxDifficulty ? DIFFICULTY_RANK[opts.maxDifficulty] : 2;
  const excludedMuscles = opts.excludeMuscles ?? [];
  const scored = allExercises(opts.custom)
    .filter((c) => !exclude.has(c.id))
    .filter((c) => c.pattern === exercise.pattern)
    .filter((c) => c.primaryMuscles.some((m) => primary.has(m)))
    .filter((c) => !opts.equipment || isAvailable(c, opts.equipment))
    .filter((c) => !c.primaryMuscles.some((m) => excludedMuscles.includes(m)))
    .filter((c) => DIFFICULTY_RANK[c.difficulty] <= max)
    .map((c) => {
      const shared = c.primaryMuscles.filter((m) => primary.has(m)).length;
      const score =
        shared * 10 +
        (c.tracking === exercise.tracking ? 4 : 0) +
        (c.compound === exercise.compound ? 3 : 0) +
        (c.perSide === exercise.perSide ? 1 : 0) -
        Math.abs(DIFFICULTY_RANK[c.difficulty] - DIFFICULTY_RANK[exercise.difficulty]) * 2;
      return { c, score, fav: favorites.has(c.id) ? 1 : 0 };
    })
    .sort((a, b) => b.fav - a.fav || b.score - a.score || a.c.name.localeCompare(b.c.name))
    .map((s) => s.c);
  return opts.limit ? scored.slice(0, opts.limit) : scored;
}

/**
 * Similar exercises for the detail page: same pattern and overlapping primary muscles, any
 * equipment, ranked by relevance.
 */
export function similarExercises(exercise: ExerciseDefinition, n = 6, custom?: CustomLookup): ExerciseDefinition[] {
  return alternativesFor(exercise, { custom, limit: n });
}

export type BodySide = "front" | "back";

export interface MuscleGroupInfo {
  id: MuscleGroup;
  label: string;
  /** Recovery region it belongs to. */
  region: MuscleRegion;
  /** Where it is drawn on a front/back body map (core and shoulders appear on both). */
  sides: readonly BodySide[];
}

/** Metadata for browse-by-muscle and the body map. */
export const MUSCLE_GROUPS: readonly MuscleGroupInfo[] = [
  { id: "chest", label: "Chest", region: "chest", sides: ["front"] },
  { id: "back", label: "Back", region: "back", sides: ["back"] },
  { id: "shoulders", label: "Shoulders", region: "shoulders", sides: ["front", "back"] },
  { id: "biceps", label: "Biceps", region: "arms", sides: ["front"] },
  { id: "triceps", label: "Triceps", region: "arms", sides: ["back"] },
  { id: "forearms", label: "Forearms", region: "arms", sides: ["front", "back"] },
  { id: "traps", label: "Traps", region: "back", sides: ["back"] },
  { id: "core", label: "Core", region: "core", sides: ["front", "back"] },
  { id: "quads", label: "Quads", region: "legs", sides: ["front"] },
  { id: "hamstrings", label: "Hamstrings", region: "legs", sides: ["back"] },
  { id: "glutes", label: "Glutes", region: "legs", sides: ["back"] },
  { id: "calves", label: "Calves", region: "legs", sides: ["back"] },
];

export const MUSCLE_GROUP_BY_ID: ReadonlyMap<MuscleGroup, MuscleGroupInfo> = new Map(MUSCLE_GROUPS.map((m) => [m.id, m]));
