/**
 * The time model (PROGRAMMING.md §3.2): one estimator for program days, built workouts and
 * logged sessions, used by Today, Train, the program pages, the plan builder and the generator.
 *
 * Per straight-set exercise:
 *   warm-up sets × (30 s set + 60 s rest)
 *   + working sets × set time + (working sets − 1) × rest
 *   + transition (90 s with equipment to set up, 45 s for bodyweight work)
 * The rest after the last set is replaced by the transition (you walk to the next station
 * instead of resting where you are).
 *
 * Per superset (or tri-set) of n exercises: every round is each partner's set with
 * `SUPERSET_PARTNER_REST_S` between partners, then the pair's rest (the longest member rest)
 * before the next round; one transition for the group plus 30 s to set up each extra station.
 * In a metcon the movements follow each other (`METCON_TRANSITION_S`), with no rest between them.
 *
 * Set time: reps × 3.5 s (3–4 s per controlled rep; 2.5 s for explosive work), holds at their
 * duration, carries at ~1 m/s loaded walking, runs at 6:00 a km. Unilateral work counts both sides.
 *
 * Calibration: a typical intermediate 60-minute session — back squat 4 × 6 with 3 ramps and
 * 3 min rest, bench 4 × 8 with 2 ramps and 150 s rest, row 3 × 10 at 120 s, RDL 3 × 10 at
 * 120 s, curls 3 × 12 at 60 s, plank 3 × 45 s at 45 s — estimates at 55 minutes, which matches
 * stopwatch timing of such sessions (squat ≈ 16 min, bench ≈ 14, row/RDL ≈ 7 each, curls ≈ 6,
 * plank ≈ 5). See time.test.ts.
 */
import { getExercise, type CustomLookup } from "../catalog/exercises";
import type { ExerciseDefinition, ExerciseRole, ProgramDay, ProgramExercise, Workout, WorkoutExercise } from "../types";
import { regionOf } from "./recovery";
import { inferRole } from "./roles";

/** Seconds per controlled rep (spec: 3–4 s). */
export const SECONDS_PER_REP = 3.5;
/** Seconds per explosive rep (swings, jumps, throws). */
export const SECONDS_PER_POWER_REP = 2.5;
/** Per-rep time where the rep includes a hold or a long sequence. */
export const REP_SECONDS_OVERRIDE: Readonly<Record<string, number>> = {
  bird_dog: 6, // 5 s hold + reset
  mcgill_curlup: 10, // 8–10 s hold
  turkish_getup: 25, // one get-up, up and down
  kettlebell_swing: 2,
};
/** Loaded walking speed, m/s. */
export const CARRY_SPEED_MS = 1.0;
/** Speeds of the other distances, m/s: running at 6:00 a km, the ergs at about 2:15 per 500 m. */
export const DISTANCE_SPEED_MS: Readonly<Record<string, number>> = {
  bear_crawl: 0.5,
  burpee_broad_jump: 0.5,
  run: 1000 / 360,
  row_erg: 500 / 135,
  ski_erg: 500 / 135,
};
/** Inside a metcon the next movement starts as soon as you get to it. */
export const METCON_TRANSITION_S = 15;
/** A warm-up set: ~30 s of work plus ~60 s to change plates and breathe. */
export const WARMUP_SET_S = 30 + 60;
/** Moving to and setting up the next exercise. */
export const TRANSITION_S = 90;
/** Bodyweight exercises need no setup. */
export const BODYWEIGHT_TRANSITION_S = 45;
/** Rest between superset partners (owner spec: 30–45 s). */
export const SUPERSET_PARTNER_REST_S = 30;
/** Extra setup per additional station in a superset. */
export const SUPERSET_EXTRA_STATION_S = 30;

/** How many sides one set covers (unilateral work is done per side). */
export function sidesPerSet(def: ExerciseDefinition | undefined): 1 | 2 {
  if (!def) return 1;
  if ((def.tags ?? []).includes("unilateral")) return 2;
  if (def.perSide && (def.tracking === "duration" || def.pattern === "core" || def.pattern === "lunge")) return 2;
  return 1;
}

/** Seconds to perform one working set with a target of `reps` (seconds for holds, metres for carries). */
export function setSeconds(def: ExerciseDefinition | undefined, reps: number): number {
  const sides = sidesPerSet(def);
  if (!def) return reps * SECONDS_PER_REP;
  if (def.tracking === "duration") return reps * sides;
  if (def.tracking === "carry") return reps / (DISTANCE_SPEED_MS[def.id] ?? CARRY_SPEED_MS);
  const per = REP_SECONDS_OVERRIDE[def.id] ?? (def.pattern === "power" || (def.tags ?? []).includes("power") ? SECONDS_PER_POWER_REP : SECONDS_PER_REP);
  return reps * per * sides;
}

export function transitionSeconds(def: ExerciseDefinition | undefined): number {
  if (!def) return TRANSITION_S;
  return def.equipment.every((e) => e === "bodyweight") ? BODYWEIGHT_TRANSITION_S : TRANSITION_S;
}

/** Ramp-set count for a working load at `relativeLoad` × bodyweight (§3.7), before the 60+ extra. */
export function rampCount(relativeLoad: number): number {
  if (!(relativeLoad >= 0.4)) return 0;
  if (relativeLoad <= 0.8) return 1;
  if (relativeLoad <= 1.25) return 2;
  return 3;
}

/** One exercise as the time model sees it. */
export interface TimedItem {
  exerciseId: string;
  sets: number;
  /** Target per working set (reps, seconds or metres). */
  reps: number[];
  restS: number;
  warmupSets: number;
  supersetGroup: string | null;
  /** Part of a metcon: no rest before the next movement of the round. */
  metcon?: boolean;
}

export interface TimeBreakdown {
  totalS: number;
  /** One entry per straight exercise or superset group, in session order. */
  blocks: Array<{ exerciseIds: string[]; seconds: number }>;
}

/** Seconds for a list of timed items. */
export function estimateItemsSeconds(items: readonly TimedItem[], custom?: CustomLookup): TimeBreakdown {
  const blocks: TimeBreakdown["blocks"] = [];
  let i = 0;
  while (i < items.length) {
    const g = items[i]!.supersetGroup;
    let j = i + 1;
    if (g) while (j < items.length && items[j]!.supersetGroup === g) j++;
    const group = items.slice(i, j).filter((x) => x.sets > 0);
    i = j;
    if (group.length === 0) continue;
    const defs = group.map((x) => getExercise(x.exerciseId, custom));
    let s = 0;
    for (const x of group) s += x.warmupSets * WARMUP_SET_S;
    if (group.length === 1) {
      const x = group[0]!;
      const def = defs[0];
      s += x.reps.reduce((a, r) => a + setSeconds(def, r), 0) + Math.max(0, x.sets - 1) * x.restS + transitionSeconds(def);
    } else {
      const rounds = Math.max(...group.map((x) => x.sets));
      const rest = Math.max(...group.map((x) => x.restS));
      for (let r = 0; r < rounds; r++) {
        const inRound = group.map((x, k) => ({ x, def: defs[k] })).filter((m) => r < m.x.sets);
        s += inRound.reduce((a, m) => a + setSeconds(m.def, m.x.reps[r] ?? m.x.reps[m.x.reps.length - 1] ?? 0), 0);
        s += Math.max(0, inRound.length - 1) * (group[0]!.metcon ? METCON_TRANSITION_S : SUPERSET_PARTNER_REST_S);
        if (r < rounds - 1) s += rest;
      }
      s += Math.max(...defs.map(transitionSeconds)) + (group.length - 1) * SUPERSET_EXTRA_STATION_S;
    }
    blocks.push({ exerciseIds: group.map((x) => x.exerciseId), seconds: s });
  }
  return { totalS: blocks.reduce((a, b) => a + b.seconds, 0), blocks };
}

export interface TimeOptions {
  custom?: CustomLookup;
  /** Lifter age: from 60 every ramp gets one extra set (§3.7). */
  age?: number;
}

const ROLES_WITH_RAMPS: ReadonlySet<ExerciseRole> = new Set(["main", "secondary"]);

/**
 * Predicted warm-up sets for program exercises: the first loaded compound per body region gets
 * the ramp its typical load calls for (catalogue multiplier as a proxy for load ÷ bodyweight),
 * the same rule `buildWorkout` applies with real loads.
 */
export function predictedWarmups(exercises: readonly ProgramExercise[], opts: TimeOptions = {}): number[] {
  const warmed = new Set<string>();
  return exercises.map((pe, i) => {
    const def = getExercise(pe.exerciseId, opts.custom);
    if (!def || def.tracking !== "weight_reps" || !def.compound) return 0;
    const role = inferRole(exercises, i, opts.custom);
    if (!ROLES_WITH_RAMPS.has(role)) return 0;
    const region = regionOf(def.primaryMuscles[0]!);
    if (warmed.has(region)) return 0;
    warmed.add(region);
    const n = rampCount(def.bodyweightMultiplier * (def.perSide ? 2 : 1));
    return n === 0 ? 0 : n + ((opts.age ?? 0) >= 60 ? 1 : 0);
  });
}

function mid(repMin: number, repMax: number): number {
  return (repMin + repMax) / 2;
}

type Input = ProgramDay | Workout | ReadonlyArray<ProgramExercise | WorkoutExercise>;

function isWorkoutExercise(e: ProgramExercise | WorkoutExercise): e is WorkoutExercise {
  return "target" in e;
}

/** Timed items for any input shape. */
export function timedItems(input: Input, opts: TimeOptions = {}): TimedItem[] {
  const list: ReadonlyArray<ProgramExercise | WorkoutExercise> = Array.isArray(input)
    ? (input as ReadonlyArray<ProgramExercise | WorkoutExercise>)
    : (input as ProgramDay | Workout).exercises;
  if (list.length === 0) return [];
  if (isWorkoutExercise(list[0]!)) {
    return (list as readonly WorkoutExercise[])
      .filter((e) => !e.skipped)
      .map((e) => {
        const working = e.sets.filter((s) => s.kind === "working");
        const fallback = mid(e.target.repMin, e.target.repMax);
        const def = getExercise(e.exerciseId, opts.custom);
        const reps = working.map((s) => {
          const t = s.targetReps ?? (def?.tracking === "duration" ? s.durationS : def?.tracking === "carry" ? s.distanceM : s.reps);
          return t != null && t > 0 ? t : fallback;
        });
        return {
          exerciseId: e.exerciseId,
          sets: working.length,
          reps,
          restS: e.target.restS,
          warmupSets: e.sets.filter((s) => s.kind === "warmup").length,
          supersetGroup: e.supersetGroup ?? null,
          metcon: e.role === "metcon",
        };
      });
  }
  const pes = list as readonly ProgramExercise[];
  const warm = predictedWarmups(pes, opts);
  return pes.map((e, i) => ({
    exerciseId: e.exerciseId,
    sets: e.sets,
    reps: Array.from({ length: e.sets }, () => mid(e.repMin, e.repMax)),
    restS: e.restS,
    warmupSets: warm[i] ?? 0,
    supersetGroup: e.supersetGroup ?? null,
    metcon: e.role === "metcon",
  }));
}

/** Estimated seconds with a per-block breakdown. */
export function estimateSessionSeconds(input: Input, opts: TimeOptions = {}): TimeBreakdown {
  return estimateItemsSeconds(timedItems(input, opts), opts.custom);
}

/** Estimated session length in whole minutes (at least 1). The single source used everywhere. */
export function estimateSessionMinutes(input: Input, opts: TimeOptions = {}): number {
  return Math.max(1, Math.round(estimateSessionSeconds(input, opts).totalS / 60));
}

/** True when `minutes` is within ±10% of the target session length. */
export function fitsSession(minutes: number, sessionMinutes: number, tolerance = 0.1): boolean {
  return minutes >= sessionMinutes * (1 - tolerance) && minutes <= sessionMinutes * (1 + tolerance);
}
