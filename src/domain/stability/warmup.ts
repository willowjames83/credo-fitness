/**
 * Warm-up generator. Builds a short routine tailored to the session about to be performed:
 *
 *  1. Opener: raise the heart rate (and, with time to spare, a breathing reset first).
 *  2. The McGill Big 3, abbreviated to fit the time.
 *  3. Mobility, balance and activation drills chosen by how well their `preparesFor` patterns
 *     and `regions` overlap the session, ordered general → specific, ending with power prep.
 *
 * The result is deterministic for the same input and fits the time budget.
 */
import {
  MOBILITY_DRILLS,
  MOVEMENT_PATTERNS,
  MUSCLE_REGIONS,
  type MobilityRoutine,
  type MobilityRoutineItem,
} from "../catalog/mobility";
import type { MobilityDrill, MovementPattern, MuscleRegion } from "../types";
import { buildSteps, itemDurationS, totalDurationS } from "./player";

export interface WarmupInput {
  patterns: MovementPattern[];
  regions: MuscleRegion[];
  /** Time budget in minutes. Defaults to 6; clamped to 3–30. */
  minutes?: number;
}

export const DEFAULT_WARMUP_MINUTES = 6;
const MIN_MINUTES = 3;
const MAX_MINUTES = 30;
/** Most specific drills a warm-up includes, however long the budget. */
const MAX_SPECIFIC_DRILLS = 10;
/** Dose caps keep warm-up drills brief and dynamic. */
const WARMUP_MAX_REPS = 10;
const WARMUP_MAX_HOLD_S = 30;

const BIG_3 = ["mcgill_curlup", "side_plank", "bird_dog"] as const;
const RAISE_ID = "jumping_jacks";
const BREATH_ID = "supine_90_90_breathing";
/** Used when the session gives nothing to tailor to. */
const GENERAL_PATTERNS: MovementPattern[] = ["squat", "hinge", "push", "pull"];

/** The catalogue lists drills easiest and most general first; used to break ties. */
const CATALOGUE_ORDER = new Map(MOBILITY_DRILLS.map((drill, index) => [drill.id, index]));

const PATTERN_REGIONS: Record<MovementPattern, MuscleRegion[]> = {
  push: ["chest", "shoulders", "arms"],
  pull: ["back", "shoulders", "arms"],
  hinge: ["legs", "back", "core"],
  squat: ["legs", "core"],
  lunge: ["legs", "core"],
  carry: ["arms", "shoulders", "core"],
  core: ["core"],
  power: ["legs", "core"],
  isolation: ["arms"],
  cardio: ["legs"],
};

const PATTERN_LABELS: Record<MovementPattern, string> = {
  push: "push",
  pull: "pull",
  hinge: "hinge",
  squat: "squat",
  lunge: "lunge",
  carry: "carry",
  core: "core",
  power: "power",
  isolation: "arms",
  cardio: "run",
};

/** Regions loaded by a set of movement patterns, unique and in canonical order. */
export function patternsToRegions(patterns: readonly MovementPattern[]): MuscleRegion[] {
  const hit = new Set(patterns.flatMap((pattern) => PATTERN_REGIONS[pattern] ?? []));
  return MUSCLE_REGIONS.filter((region) => hit.has(region));
}

/** Expected seconds for a routine, matching what the guided player will run. */
export function routineDurationS(routine: Pick<MobilityRoutine, "items">): number {
  return totalDurationS(buildSteps(routine));
}

function big3Items(budgetS: number): MobilityRoutineItem[] {
  if (budgetS < 5 * 60) {
    return [
      { drillId: "mcgill_curlup", reps: 2 },
      { drillId: "side_plank", durationS: 10 },
      { drillId: "bird_dog", reps: 2 },
    ];
  }
  if (budgetS < 10 * 60) {
    return [
      { drillId: "mcgill_curlup", reps: 3 },
      { drillId: "side_plank", durationS: 10, sets: 2 },
      { drillId: "bird_dog", reps: 3 },
    ];
  }
  return [
    { drillId: "mcgill_curlup", reps: 5 },
    { drillId: "side_plank", durationS: 10, sets: 3 },
    { drillId: "bird_dog", reps: 4 },
  ];
}

function openerItems(budgetS: number): MobilityRoutineItem[] {
  const raise: MobilityRoutineItem = { drillId: RAISE_ID, durationS: budgetS < 5 * 60 ? 30 : 45 };
  return budgetS >= 8 * 60 ? [{ drillId: BREATH_ID, durationS: 45 }, raise] : [raise];
}

function warmupDose(drill: MobilityDrill): MobilityRoutineItem {
  if (drill.durationS !== undefined) {
    return { drillId: drill.id, durationS: Math.min(drill.durationS, WARMUP_MAX_HOLD_S) };
  }
  return { drillId: drill.id, reps: Math.min(drill.reps ?? WARMUP_MAX_REPS, WARMUP_MAX_REPS) };
}

/** Order phases: general mobility, then balance, then activation, then power prep. */
function phaseOf(drill: MobilityDrill): number {
  if (drill.kind === "mobility") return 0;
  if (drill.kind === "balance") return 1;
  if (drill.preparesFor.includes("power")) return 3;
  return 2;
}

interface Candidate {
  drill: MobilityDrill;
  patternHits: number;
  score: number;
}

/**
 * Generates a warm-up for a session of the given movement patterns and regions.
 * Deterministic: the same input always yields the same routine.
 */
export function generateWarmup(input: WarmupInput): MobilityRoutine {
  const minutes = Math.min(
    MAX_MINUTES,
    Math.max(MIN_MINUTES, Number.isFinite(input.minutes) ? input.minutes! : DEFAULT_WARMUP_MINUTES),
  );
  const budgetS = Math.round(minutes * 60);

  // Canonical, de-duplicated inputs so order and repeats in the input do not matter.
  const requested = MOVEMENT_PATTERNS.filter((pattern) => input.patterns.includes(pattern));
  const tailored = requested.length > 0 || input.regions.length > 0;
  const patterns = tailored ? requested : GENERAL_PATTERNS;
  const regionSet = new Set<MuscleRegion>([...input.regions, ...patternsToRegions(patterns)]);

  const items: MobilityRoutineItem[] = [...openerItems(budgetS), ...big3Items(budgetS)];
  let usedS = items.reduce((sum, item) => sum + itemDurationS(item), 0);

  const excluded = new Set<string>([...BIG_3, RAISE_ID]);
  const candidates: Candidate[] = MOBILITY_DRILLS.filter(
    (drill) =>
      !excluded.has(drill.id) &&
      (drill.kind === "mobility" || drill.kind === "activation" || drill.kind === "balance"),
  )
    .map((drill) => {
      const patternHits = drill.preparesFor.filter((p) => patterns.includes(p)).length;
      const regionHits = drill.regions.filter((r) => regionSet.has(r)).length;
      return { drill, patternHits, score: 3 * patternHits + regionHits };
    })
    .filter((c) => (patterns.length > 0 ? c.patternHits > 0 : c.score > 0))
    .sort(
      (a, b) =>
        b.score - a.score ||
        phaseOf(a.drill) - phaseOf(b.drill) ||
        CATALOGUE_ORDER.get(a.drill.id)! - CATALOGUE_ORDER.get(b.drill.id)!,
    );

  const chosen: MobilityDrill[] = [];
  const tryAdd = (drill: MobilityDrill): boolean => {
    if (chosen.length >= MAX_SPECIFIC_DRILLS || chosen.includes(drill)) return false;
    const seconds = itemDurationS(warmupDose(drill));
    if (usedS + seconds > budgetS) return false;
    chosen.push(drill);
    usedS += seconds;
    return true;
  };

  // Coverage pass: the best drill that fits for each pattern (the Big 3 already cover core).
  for (const pattern of patterns) {
    if (pattern === "core") continue;
    if (chosen.some((drill) => drill.preparesFor.includes(pattern))) continue;
    for (const candidate of candidates) {
      if (candidate.drill.preparesFor.includes(pattern) && tryAdd(candidate.drill)) break;
    }
  }
  // Fill pass: highest overall overlap first.
  for (const candidate of candidates) tryAdd(candidate.drill);

  chosen.sort(
    (a, b) =>
      phaseOf(a) - phaseOf(b) ||
      b.preparesFor.length - a.preparesFor.length ||
      CATALOGUE_ORDER.get(a.id)! - CATALOGUE_ORDER.get(b.id)!,
  );
  items.push(...chosen.map(warmupDose));

  const totalS = items.reduce((sum, item) => sum + itemDurationS(item), 0);
  const requestedRegions = MUSCLE_REGIONS.filter((region) => input.regions.includes(region));
  const focus =
    requested.length > 0 ? requested.map((p) => PATTERN_LABELS[p]) : (requestedRegions as string[]);
  const name = focus.length > 0 ? `${capitalise(joinWords(focus))} warm-up` : "General warm-up";
  const chosenNames = chosen.map((drill) => lowerFirst(drill.name));
  const summary =
    chosenNames.length > 0
      ? `Raise, McGill Big 3, then ${joinWords(chosenNames)}.`
      : "Raise and McGill Big 3.";

  return {
    id: `warmup_${[...requested, ...requestedRegions].join("_") || "general"}_${budgetS}`,
    name,
    kind: "warmup",
    summary,
    estimatedMinutes: Math.max(1, Math.round(totalS / 60)),
    items,
  };
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Hip circles (CARs)" → "hip circles (CARs)"; leaves acronyms and proper names alone. */
function lowerFirst(text: string): string {
  return /^[A-Z][a-z]/.test(text) && !text.startsWith("McGill")
    ? text.charAt(0).toLowerCase() + text.slice(1)
    : text;
}

function joinWords(words: string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}
