/**
 * Recommended working loads, live autoregulation and warm-up sets.
 *
 * Load sources, in order of preference (PLAN §4, PRD §3.1 step 4):
 *   1. History — the last session of this exercise, progressed by RIR (0 → hold, 1–2 → +2.5%,
 *      3+ → +5%), held or cut after missed rep floors, rounded to real plates.
 *   2. e1RM — when history is stale (> 28 days) or the rep range changed, the best e1RM of the
 *      last 90 days (logged sets and lift benchmarks alike) × goal-based intensity.
 *   3. Derived — a parent lift's e1RM (e.g. onboarding bench 1RM → incline DB press) ×
 *      derived ratio × min(70%, goal intensity).
 *   4. Estimate — bodyweight × exercise multiplier × experience × sex × age, scaled by a
 *      conservative factor. Deliberately light: the first session calibrates.
 */
import { getExercise, type CustomLookup } from "../catalog/exercises";
import type {
  BenchmarkResult,
  ExerciseDefinition,
  ExperienceLevel,
  Id,
  MassUnit,
  Profile,
  Sex,
  Timestamp,
  TrainingGoal,
  Workout,
  WorkoutSet,
} from "../types";
import {
  MS_PER_DAY,
  ageFrom,
  defaultBarKg,
  displayIncrement,
  formatMass,
  fromDisplayMass,
  isBarbellLoaded,
  roundLoadKg,
  toDisplayMass,
} from "../units";
import { bestE1rm, exerciseHistory, loadForReps } from "./e1rm";

// ───────────────────────────── goal schemes ─────────────────────────────

export interface GoalScheme {
  /** Rep range for compound lifts. */
  compound: [number, number];
  /** Rep range for isolation work. */
  isolation: [number, number];
  /** Target intensity band, fraction of 1RM (PRD §3.1 step 4). */
  intensity: [number, number];
}

export const GOAL_SCHEMES: Readonly<Record<TrainingGoal, GoalScheme>> = {
  build_muscle: { compound: [8, 12], isolation: [10, 15], intensity: [0.65, 0.75] },
  increase_strength: { compound: [3, 6], isolation: [8, 12], intensity: [0.8, 0.9] },
  get_lean: { compound: [12, 15], isolation: [12, 15], intensity: [0.55, 0.65] },
  longevity: { compound: [6, 10], isolation: [10, 15], intensity: [0.65, 0.8] },
  general_fitness: { compound: [8, 12], isolation: [10, 15], intensity: [0.65, 0.75] },
};

/** Loaded strength exercises take the goal's rep range; timed, carried, core and power work keep their defaults. */
export function goalRepRange(goal: TrainingGoal, exercise: ExerciseDefinition): { repMin: number; repMax: number } {
  const keepDefaults =
    exercise.tracking !== "weight_reps" || exercise.pattern === "core" || exercise.pattern === "power" || exercise.pattern === "carry";
  if (keepDefaults) return { repMin: exercise.defaults.repMin, repMax: exercise.defaults.repMax };
  const [repMin, repMax] = exercise.compound ? GOAL_SCHEMES[goal].compound : GOAL_SCHEMES[goal].isolation;
  return { repMin, repMax };
}

/**
 * Fraction of 1RM for a rep target: the Epley load for (repMax + 1) reps — roughly 1–2 reps
 * in reserve across the range — clamped to the goal's intensity band.
 */
export function targetIntensity(goal: TrainingGoal, repMax: number): number {
  const [lo, hi] = GOAL_SCHEMES[goal].intensity;
  const epleyFraction = loadForReps(1, repMax + 1);
  return Math.min(hi, Math.max(lo, epleyFraction));
}

// ───────────────────────────── estimate factors ─────────────────────────────

export const EXPERIENCE_FACTOR: Readonly<Record<ExperienceLevel, number>> = {
  beginner: 0.65,
  intermediate: 1.0,
  advanced: 1.25,
};

/**
 * Exercise multipliers (ported from the iOS library) sit near a median lifter's working
 * weight; this factor makes first-session estimates deliberately light.
 */
export const CONSERVATIVE_START = 0.8;

/** Women's strength relative to men's, from the medians of the strength standards tables. */
export function sexFactor(sex: Sex, exercise: Pick<ExerciseDefinition, "pattern">): number {
  if (sex === "male") return 1;
  switch (exercise.pattern) {
    case "squat":
    case "hinge":
    case "lunge":
      return 0.75;
    case "carry":
      return 0.7;
    case "push":
    case "pull":
    case "isolation":
      return 0.6;
    default:
      return 0.65;
  }
}

/** Age decline relative to under-40s, from the medians of the strength standards tables. */
export function ageFactor(age: number): number {
  if (age < 40) return 1;
  if (age < 50) return 0.95;
  if (age < 60) return 0.85;
  return 0.7;
}

/**
 * 1RM ratios relative to a parent lift (iOS `workingWeightFromBenchmark`, extended). Per-side
 * exercises give the load per hand. Parents are lifts with onboarding benchmarks.
 */
export const DERIVED_RATIOS: Readonly<Record<Id, { from: Id; ratio: number }>> = {
  // Bench family
  incline_bench: { from: "bench_press", ratio: 0.85 },
  close_grip_bench: { from: "bench_press", ratio: 0.9 },
  incline_db_press: { from: "bench_press", ratio: 0.35 },
  db_bench_press: { from: "bench_press", ratio: 0.38 },
  db_floor_press: { from: "bench_press", ratio: 0.35 },
  ohp: { from: "bench_press", ratio: 0.62 },
  db_ohp: { from: "bench_press", ratio: 0.25 },
  // Squat family
  front_squat: { from: "back_squat", ratio: 0.8 },
  box_squat: { from: "back_squat", ratio: 0.9 },
  leg_press: { from: "back_squat", ratio: 1.5 },
  bulgarian_split_squat: { from: "back_squat", ratio: 0.3 },
  walking_lunge: { from: "back_squat", ratio: 0.25 },
  reverse_lunge: { from: "back_squat", ratio: 0.25 },
  goblet_squat: { from: "back_squat", ratio: 0.35 },
  // Deadlift family (onboarding uses the hex bar; conventional ≈ hex ÷ 1.05)
  deadlift: { from: "trap_bar_deadlift", ratio: 0.95 },
  rdl: { from: "trap_bar_deadlift", ratio: 0.67 },
  single_leg_rdl: { from: "trap_bar_deadlift", ratio: 0.19 },
  db_rdl: { from: "trap_bar_deadlift", ratio: 0.25 },
  hip_thrust: { from: "trap_bar_deadlift", ratio: 0.9 },
};

/** Derived ratios never start above this fraction of the derived 1RM (PLAN §4: 70%). */
export const DERIVED_START_CAP = 0.7;

// ───────────────────────────── recommendation ─────────────────────────────

export interface LoadContext {
  workouts: readonly Workout[];
  /** Lift benchmark results (onboarding 1RMs and tests). */
  benchmarks?: readonly BenchmarkResult[];
  profile: Pick<Profile, "sex" | "experience" | "goal" | "birthYear">;
  bodyMassKg: number;
  asOf: Timestamp;
  /** Display unit for plate rounding and rationale text. Default kg. */
  unit?: MassUnit;
  /** Prescribed rep range; defaults to the goal scheme for this exercise. */
  target?: { repMin: number; repMax: number };
  custom?: CustomLookup;
}

export type LoadSource = "history" | "e1rm" | "derived" | "estimate" | "bodyweight";

export interface LoadRecommendation {
  /** Recommended working load in kg (per hand for per-side exercises). 0 = bodyweight/unloaded. */
  massKg: number;
  /** One sentence explaining "why this weight". */
  rationale: string;
  source: LoadSource;
}

const STALE_DAYS = 28;
const E1RM_WINDOW_DAYS = 90;

function minimumLoad(exercise: ExerciseDefinition, unit: MassUnit): number {
  if (isBarbellLoaded(exercise) && exercise.compound) return exercise.equipment.includes("trap_bar") ? 25 : defaultBarKg(unit);
  return fromDisplayMass(displayIncrement(exercise, unit), unit);
}

function finalise(kg: number, exercise: ExerciseDefinition, unit: MassUnit, mode: "nearest" | "down"): number {
  return Math.max(minimumLoad(exercise, unit), roundLoadKg(kg, exercise, unit, mode));
}

function oneStep(exercise: ExerciseDefinition, unit: MassUnit): number {
  return fromDisplayMass(displayIncrement(exercise, unit), unit);
}

/** Recommended working load for the next session of an exercise. */
export function recommendedLoad(exercise: ExerciseDefinition, ctx: LoadContext): LoadRecommendation {
  const unit = ctx.unit ?? "kg";
  const fmt = (kg: number) => formatMass(kg, unit);
  const target = ctx.target ?? goalRepRange(ctx.profile.goal, exercise);
  const sessions = exerciseHistory(ctx.workouts, exercise.id, { asOf: ctx.asOf, custom: ctx.custom });
  const loaded = sessions.filter((s) => s.topMassKg > 0);
  const last = loaded[loaded.length - 1];

  const unloadedByDefault = exercise.bodyweightMultiplier === 0 || exercise.tracking === "duration";
  if (!last && unloadedByDefault) {
    const what = exercise.tracking === "duration" ? `hold ${target.repMin}–${target.repMax} s` : `${target.repMin}–${target.repMax} reps`;
    const lastBw = sessions[sessions.length - 1];
    const detail = lastBw && lastBw.maxReps > 0 ? ` Last time: best set ${lastBw.maxReps} reps.` : "";
    return { massKg: 0, rationale: `Bodyweight — ${what}.${detail}`, source: "bodyweight" };
  }

  // 1. History
  if (last) {
    const days = (ctx.asOf - last.at) / MS_PER_DAY;
    const avgReps = last.reps.reduce((a, b) => a + b, 0) / Math.max(1, last.reps.length);
    const rangeChanged = avgReps < target.repMin - 2 || avgReps > target.repMax + 2;
    if (days <= STALE_DAYS && !rangeChanged) {
      const top = last.topMassKg;
      const minReps = Math.min(...last.topSetReps);
      const repsText = last.topSetReps.join(", ");
      const base = `Last time ${fmt(top)} × ${repsText}`;
      if (minReps <= target.repMin - 2) {
        const kg = roundLoadKg(top * 0.9, exercise, unit, "nearest");
        return { massKg: Math.min(kg, top - oneStep(exercise, unit)), rationale: `${base}, 2+ reps under the floor of ${target.repMin} → −10%.`, source: "history" };
      }
      if (minReps < target.repMin) {
        return { massKg: top, rationale: `${base}, just under ${target.repMin} reps → hold and own it.`, source: "history" };
      }
      let factor = 1;
      let why: string;
      if (last.rir != null) {
        if (last.rir <= 0) why = "at 0 RIR → hold";
        else if (last.rir <= 2) {
          factor = 1.025;
          why = `at ${last.rir} RIR → +2.5%`;
        } else {
          factor = 1.05;
          why = `with 3+ RIR → +5%`;
        }
      } else if (minReps >= target.repMax) {
        factor = 1.025;
        why = `top of the ${target.repMin}–${target.repMax} range → +2.5%`;
      } else {
        why = `→ hold and add reps toward ${target.repMax}`;
      }
      if (factor === 1) return { massKg: top, rationale: `${base} ${why}.`, source: "history" };
      let kg = roundLoadKg(top * factor, exercise, unit, "nearest");
      if (kg <= top + 1e-6) kg = top + oneStep(exercise, unit);
      return { massKg: kg, rationale: `${base} ${why}.`, source: "history" };
    }
    // Stale or the rep range changed: fall through to e1RM.
    const best = bestE1rm(ctx.workouts, exercise.id, {
      asOf: ctx.asOf,
      since: ctx.asOf - E1RM_WINDOW_DAYS * MS_PER_DAY,
      benchmarks: ctx.benchmarks,
    });
    const e1rm = best?.e1rmKg ?? last.e1rmKg;
    if (e1rm > 0) {
      const detrain = days > STALE_DAYS ? 0.9 : 1;
      const pct = targetIntensity(ctx.profile.goal, target.repMax);
      const kg = finalise(e1rm * pct * detrain, exercise, unit, "down");
      const reason = days > STALE_DAYS ? `${Math.round(days)} days since you last trained it, so −10%` : "new rep range";
      return {
        massKg: kg,
        rationale: `${Math.round(pct * 100)}% of your estimated 1RM of ${fmt(e1rm)} for ${target.repMin}–${target.repMax} reps (${reason}).`,
        source: "e1rm",
      };
    }
    return { massKg: last.topMassKg, rationale: `Last time ${fmt(last.topMassKg)} → repeat it.`, source: "history" };
  }

  // 2. e1RM from benchmarks only (e.g. onboarding 1RM for this exact lift)
  const direct = bestE1rm([], exercise.id, { asOf: ctx.asOf, benchmarks: ctx.benchmarks });
  if (direct) {
    const pct = Math.min(DERIVED_START_CAP, targetIntensity(ctx.profile.goal, target.repMax));
    return {
      massKg: finalise(direct.e1rmKg * pct, exercise, unit, "down"),
      rationale: `${Math.round(pct * 100)}% of your 1RM of ${fmt(direct.e1rmKg)} — a conservative first session.`,
      source: "e1rm",
    };
  }

  // 3. Derived from a parent lift
  const derived = DERIVED_RATIOS[exercise.id];
  if (derived) {
    const parent = bestE1rm(ctx.workouts, derived.from, {
      asOf: ctx.asOf,
      since: ctx.asOf - E1RM_WINDOW_DAYS * MS_PER_DAY,
      benchmarks: ctx.benchmarks,
    });
    if (parent) {
      const pct = Math.min(DERIVED_START_CAP, targetIntensity(ctx.profile.goal, target.repMax));
      const parentName = getExercise(derived.from)?.name ?? derived.from;
      return {
        massKg: finalise(parent.e1rmKg * derived.ratio * pct, exercise, unit, "down"),
        rationale: `From your ${parentName} 1RM of ${fmt(parent.e1rmKg)}: ${Math.round(derived.ratio * 100)}% of it, worked at ${Math.round(pct * 100)}%.`,
        source: "derived",
      };
    }
  }

  // 4. Estimate from bodyweight
  const age = ageFrom(ctx.profile.birthYear, ctx.asOf);
  const repAdjust =
    targetIntensity(ctx.profile.goal, target.repMax) /
    Math.max(0.01, targetIntensity(ctx.profile.goal, exercise.defaults.repMax));
  const raw =
    ctx.bodyMassKg *
    exercise.bodyweightMultiplier *
    EXPERIENCE_FACTOR[ctx.profile.experience] *
    sexFactor(ctx.profile.sex, exercise) *
    ageFactor(age) *
    CONSERVATIVE_START *
    repAdjust;
  return {
    massKg: finalise(raw, exercise, unit, "down"),
    rationale: `A conservative start from your bodyweight and ${ctx.profile.experience} level — adjust after the first set.`,
    source: "estimate",
  };
}

// ───────────────────────────── autoregulation ─────────────────────────────

export interface AutoregulationHint {
  action: "reduce" | "increase_next_session" | "hold";
  /** For `reduce`: the load for the next set. */
  suggestedKg?: number;
  message: string;
}

/**
 * Live hint after a completed set (PRD §3.1 autoregulation): 2+ reps under the floor → −10%
 * next set; 2+ reps over the ceiling → flag an increase for next session; RPE-style RIR 0 on
 * an early set is a hold.
 */
export function autoregulate(
  set: Pick<WorkoutSet, "massKg" | "reps">,
  target: { repMin: number; repMax: number },
  opts: { exercise?: Pick<ExerciseDefinition, "equipment" | "incrementKg">; unit?: MassUnit } = {},
): AutoregulationHint {
  const reps = set.reps ?? 0;
  const unit = opts.unit ?? "kg";
  if (reps <= target.repMin - 2 && set.massKg > 0) {
    const ex = opts.exercise ?? { equipment: [], incrementKg: 2.5 };
    let kg = roundLoadKg(set.massKg * 0.9, ex, unit, "nearest");
    if (kg >= set.massKg) kg = Math.max(0, set.massKg - fromDisplayMass(displayIncrement(ex, unit), unit));
    return {
      action: "reduce",
      suggestedKg: kg,
      message: `${reps} reps is well under ${target.repMin}. Drop to ${formatMass(kg, unit)} for the next set.`,
    };
  }
  if (reps >= target.repMax + 2) {
    return { action: "increase_next_session", message: `${reps} reps beats the top of the range — the load goes up next session.` };
  }
  return { action: "hold", message: "On target. Keep the load." };
}

// ───────────────────────────── warm-ups ─────────────────────────────

/** Warm-up ramp for a compound: 50% × 5, 70% × 3 (PRD §3.1 step 7). Loads below the bar use the bar. */
export function warmupSets(
  workingKg: number,
  exercise: ExerciseDefinition,
  unit: MassUnit = "kg",
): Array<{ massKg: number; reps: number }> {
  if (!(workingKg > 0)) return [];
  const floor = isBarbellLoaded(exercise) ? minimumLoad(exercise, unit) : 0;
  const out: Array<{ massKg: number; reps: number }> = [];
  for (const [pct, reps] of [
    [0.5, 5],
    [0.7, 3],
  ] as const) {
    const kg = Math.max(floor, roundLoadKg(workingKg * pct, exercise, unit, "nearest"));
    if (kg <= 0 || kg >= workingKg - 1e-6) continue;
    if (out.some((s) => Math.abs(s.massKg - kg) < 1e-6)) continue;
    out.push({ massKg: kg, reps });
  }
  return out;
}

/** Convenience used by the logger: the working-load step in kg for +/- buttons. */
export function loadStepKg(exercise: Pick<ExerciseDefinition, "equipment" | "incrementKg">, unit: MassUnit): number {
  return fromDisplayMass(displayIncrement(exercise, unit), unit);
}

/** Display-unit value of a recommendation (for UI tests and share cards). */
export function displayLoad(rec: LoadRecommendation, unit: MassUnit): number {
  return Math.round(toDisplayMass(rec.massKg, unit) * 10) / 10;
}
