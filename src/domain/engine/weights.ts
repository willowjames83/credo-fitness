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
import type {
  ExerciseDefinition,
  ExerciseRole,
  MassUnit,
  RepRangePreference,
  TrainingEmphasis,
  TrainingGoal,
  WorkoutExercise,
  WorkoutSet,
} from "../types";
import { defaultBarKg, displayIncrement, formatMass, fromDisplayMass, isBarbellLoaded, roundLoadKg, toDisplayMass } from "../units";
import { effectiveReps, epley, loadForReps } from "./e1rm";
import { START_CAP, recommendSets, type LoadSource, type ProgressionContext } from "./progression";
import { formatTarget } from "./format";
import { rampCount } from "./time";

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
  hyrox: { compound: [4, 8], isolation: [8, 12], intensity: [0.75, 0.85] },
};

/** Loaded strength exercises take the goal's rep range; timed, carried, core and power work keep their defaults. */
export function goalRepRange(goal: TrainingGoal, exercise: ExerciseDefinition): { repMin: number; repMax: number } {
  const keepDefaults =
    exercise.tracking !== "weight_reps" || exercise.pattern === "core" || exercise.pattern === "power" || exercise.pattern === "carry" || exercise.pattern === "cardio";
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

// ───────────────────────────── estimate factors (defined in progression.ts) ─────────────────────────────

export { EXPERIENCE_FACTOR, CONSERVATIVE_START, sexFactor, ageFactor, DERIVED_RATIOS } from "./progression";

/** Kept for API compatibility: first sessions from an e1RM never start above this fraction of it. */
export const DERIVED_START_CAP = START_CAP;

// ───────────────────────────── preferred rep ranges ─────────────────────────────

/** Compound ranges for each preferred rep range; accessories sit one band higher (owner spec). */
export const REP_RANGES: Readonly<Record<RepRangePreference, { compound: [number, number]; accessory: [number, number] }>> = {
  "4-6": { compound: [4, 6], accessory: [8, 12] },
  "7-12": { compound: [7, 12], accessory: [10, 15] },
  "8-15": { compound: [8, 15], accessory: [12, 20] },
};

/** Default preferred range for an emphasis: strength → 4–6, otherwise 7–12. */
export function defaultRepRange(emphasis: TrainingEmphasis): RepRangePreference {
  return emphasis === "strength" ? "4-6" : "7-12";
}

/**
 * Age floors (PROGRAMMING.md §3.3): from 50 main lifts floor at 5 reps and accessories at 8;
 * from 60 at 6 and 10. Heavy low-rep sets add joint stress for little extra benefit at these ages.
 */
export function ageRepFloor(age: number, kind: "main" | "accessory"): number {
  if (age >= 60) return kind === "main" ? 6 : 10;
  if (age >= 50) return kind === "main" ? 5 : 8;
  return 0;
}

/**
 * Rep range for an exercise in a plan: timed, carried, core, power and primer work keep their
 * own targets; compounds in a main or secondary role take the preferred range; accessories and
 * isolation sit one band higher; age floors apply on top.
 */
export function repRangeFor(
  exercise: ExerciseDefinition,
  opts: { repRange: RepRangePreference; role: ExerciseRole; age?: number },
): { repMin: number; repMax: number } {
  const keep =
    exercise.tracking === "duration" ||
    exercise.tracking === "carry" ||
    exercise.pattern === "core" ||
    exercise.pattern === "power" ||
    exercise.pattern === "carry" ||
    opts.role === "primer" ||
    opts.role === "power" ||
    opts.role === "core" ||
    opts.role === "carry";
  if (keep) return { repMin: exercise.defaults.repMin, repMax: exercise.defaults.repMax };
  const r = REP_RANGES[opts.repRange];
  const compound = exercise.compound && (opts.role === "main" || opts.role === "secondary");
  let [repMin, repMax] = compound ? r.compound : r.accessory;
  if (exercise.tracking === "bodyweight_reps") {
    // Bodyweight reps keep the exercise's own range (load is fixed), nudged toward the preference.
    repMin = Math.max(exercise.defaults.repMin, Math.min(repMin, exercise.defaults.repMax - 2));
    repMax = Math.max(repMin + 2, exercise.defaults.repMax);
  }
  const floor = ageRepFloor(opts.age ?? 0, compound ? "main" : "accessory");
  if (repMin < floor) {
    repMin = floor;
    repMax = Math.max(repMax, floor + 2);
  }
  return { repMin, repMax };
}

// ───────────────────────────── recommendation ─────────────────────────────

export type LoadContext = ProgressionContext;

export type { LoadSource };

export interface LoadRecommendation {
  /** Recommended working load in kg (per hand for per-side exercises). 0 = bodyweight/unloaded. */
  massKg: number;
  /** One sentence explaining "why this weight". */
  rationale: string;
  /** The same reason in one short line. */
  brief: string;
  source: LoadSource;
}

/**
 * Recommended working load for the next session of an exercise (the first working set of
 * `recommendSets`). Without a role or progression mode in the context it uses double
 * progression, as the first engine did.
 */
export function recommendedLoad(exercise: ExerciseDefinition, ctx: LoadContext): LoadRecommendation {
  const r = recommendSets(exercise, ctx);
  return { massKg: r.massKg, rationale: r.rationale, brief: r.brief, source: r.source };
}

// ───────────────────────────── autoregulation ─────────────────────────────

export interface AutoregulationHint {
  /**
   * reduce: lighten the next set; increase: raise the next set now; increase_next_session: the
   * load goes up next time; hold: on target.
   */
  action: "reduce" | "increase" | "increase_next_session" | "hold";
  /** For `reduce` / `increase`: the load for the next set. */
  suggestedKg?: number;
  message: string;
}

export interface AutoregulateOptions {
  exercise?: Pick<ExerciseDefinition, "equipment" | "incrementKg">;
  unit?: MassUnit;
  /** RIR the lifter reported for this set. */
  rir?: number | null;
  /** Prescribed reps for this set (defaults to the range floor). */
  targetReps?: number | null;
  /** Prescribed reps in reserve. */
  targetRir?: number | null;
}

function stepOf(ex: Pick<ExerciseDefinition, "equipment" | "incrementKg">, unit: MassUnit): number {
  return fromDisplayMass(displayIncrement(ex, unit), unit);
}

/**
 * Live hint after a completed set (§3.6): 2+ reps under the target → next set −5% (exactly 2
 * under) or −10% (3+ under); 2+ reps over the target at or above the target RIR → raise the next
 * set by one increment (when the set's target and RIR are known), else flag an increase for next
 * session; otherwise hold.
 */
export function autoregulate(
  set: Pick<WorkoutSet, "massKg" | "reps">,
  target: { repMin: number; repMax: number },
  opts: AutoregulateOptions = {},
): AutoregulationHint {
  const reps = set.reps ?? 0;
  const unit = opts.unit ?? "kg";
  const ex = opts.exercise ?? { equipment: [], incrementKg: 2.5 };
  const goal = opts.targetReps ?? target.repMin;
  if (reps <= goal - 2 && set.massKg > 0) {
    const under = goal - reps;
    const pct = opts.targetReps != null && under === 2 ? 0.95 : 0.9;
    let kg = roundLoadKg(set.massKg * pct, ex, unit, "nearest");
    if (kg >= set.massKg) kg = Math.max(0, set.massKg - stepOf(ex, unit));
    return {
      action: "reduce",
      suggestedKg: kg,
      message: `${formatTarget(reps)} is well under ${goal}. Drop to ${formatMass(kg, unit)} for the next set.`,
    };
  }
  if (opts.targetReps != null && reps >= opts.targetReps + 2 && set.massKg > 0) {
    const easyEnough = opts.rir == null || opts.targetRir == null || opts.rir >= opts.targetRir;
    if (easyEnough) {
      const kg = set.massKg + stepOf(ex, unit);
      if (kg <= set.massKg * 1.1 + 1e-6 || stepOf(ex, unit) / set.massKg <= 0.1) {
        return { action: "increase", suggestedKg: kg, message: `${formatTarget(reps)} against a target of ${opts.targetReps} — go up to ${formatMass(kg, unit)} for the next set.` };
      }
    }
  }
  if (reps >= target.repMax + 2) {
    return { action: "increase_next_session", message: `${formatTarget(reps)} beats the top of the range — the load goes up next session.` };
  }
  return { action: "hold", message: "On target. Keep the load." };
}

/**
 * In-session autoregulation for one exercise after a set is checked off: applies the hint to
 * the remaining working sets and, when the completed set was a top set that moved much better
 * or worse than planned (RIR-aware e1RM off by more than 5%), recomputes the back-offs at 90% of
 * the top set the lifter actually earned. Returns the updated exercise and the hint.
 */
export function autoregulateExercise(
  exercise: WorkoutExercise,
  setId: string,
  opts: { def?: ExerciseDefinition; unit?: MassUnit } = {},
): { exercise: WorkoutExercise; hint: AutoregulationHint } {
  const unit = opts.unit ?? "kg";
  const idx = exercise.sets.findIndex((s) => s.id === setId);
  const set = exercise.sets[idx];
  const hold: AutoregulationHint = { action: "hold", message: "On target. Keep the load." };
  if (!set || set.kind !== "working") return { exercise, hint: hold };
  const def = opts.def;
  const ex = def ?? { equipment: [], incrementKg: 2.5 };
  const hint = autoregulate(set, exercise.target, { exercise: ex, unit, rir: set.rir, targetReps: set.targetReps, targetRir: set.targetRir });
  const later = (i: number) => i > idx && exercise.sets[i]!.kind === "working" && !exercise.sets[i]!.completedAt;
  let sets = exercise.sets;
  const firstWorking = exercise.sets.findIndex((s) => s.kind === "working");
  const isTop = exercise.progression === "top_set" && idx === firstWorking && set.massKg > 0 && (set.reps ?? 0) > 0;
  if (isTop && set.targetReps) {
    const plannedE = epley(set.massKg, effectiveReps(set.targetReps, set.targetRir ?? 2));
    const actualE = epley(set.massKg, effectiveReps(set.reps ?? 0, set.rir ?? set.targetRir ?? 2));
    const ratio = actualE / plannedE;
    if (Math.abs(ratio - 1) > 0.05) {
      sets = sets.map((s, i) => {
        if (!later(i)) return s;
        const reps = s.targetReps ?? s.reps ?? exercise.target.repMin;
        const raw = 0.9 * loadForReps(actualE, (set.targetReps ?? reps) + (set.targetRir ?? 2));
        const capped = Math.min(raw, s.massKg * 1.1);
        const kg = Math.max(isBarbellLoaded(ex) ? minimumLoad(ex, unit) : 0, roundLoadKg(capped, ex, unit, "down"));
        return { ...s, massKg: kg };
      });
      const kg = sets.find((s, i) => later(i))?.massKg;
      const better = ratio > 1;
      return {
        exercise: { ...exercise, sets },
        hint: kg != null
          ? { action: better ? "increase" : "reduce", suggestedKg: kg, message: `Top set moved ${better ? "better" : "worse"} than planned — back-offs ${better ? "up" : "down"} to ${formatMass(kg, unit)}.` }
          : hint,
      };
    }
  }
  if ((hint.action === "reduce" || hint.action === "increase") && hint.suggestedKg != null) {
    const kg = hint.suggestedKg;
    sets = sets.map((s, i) => (later(i) ? { ...s, massKg: kg } : s));
  }
  return { exercise: { ...exercise, sets }, hint };
}

function minimumLoad(exercise: Pick<ExerciseDefinition, "equipment" | "incrementKg"> & { compound?: boolean }, unit: MassUnit): number {
  return exercise.equipment.includes("trap_bar") ? 25 : defaultBarKg(unit);
}

// ───────────────────────────── warm-ups ─────────────────────────────

/** Ramp percentages by ramp count (§3.7). */
export const WARMUP_RAMPS: Readonly<Record<number, ReadonlyArray<readonly [number, number]>>> = {
  1: [[0.6, 5]],
  2: [
    [0.5, 5],
    [0.75, 3],
  ],
  3: [
    [0.4, 5],
    [0.6, 3],
    [0.8, 2],
  ],
  4: [
    [0.3, 8],
    [0.5, 5],
    [0.7, 3],
    [0.85, 2],
  ],
};

/**
 * Warm-up ramp for a working load (§3.7). With `bodyMassKg`, the ramp scales with the load
 * relative to bodyweight (both hands for per-side lifts): none below ~0.4×, one set to ~0.8×,
 * two to ~1.25×, three above; lifters 60+ get one extra. Without it, the first engine's
 * 50% × 5, 70% × 3. Loads below the bar use the bar; duplicates and sets at the working load
 * are dropped.
 */
export function warmupSets(
  workingKg: number,
  exercise: ExerciseDefinition,
  unit: MassUnit = "kg",
  opts: { bodyMassKg?: number; age?: number } = {},
): Array<{ massKg: number; reps: number }> {
  if (!(workingKg > 0)) return [];
  let ramp: ReadonlyArray<readonly [number, number]>;
  if (opts.bodyMassKg && opts.bodyMassKg > 0) {
    const total = workingKg * (exercise.perSide ? 2 : 1);
    let n = rampCount(total / opts.bodyMassKg);
    if ((opts.age ?? 0) >= 60) n += 1;
    if (n === 0) return [];
    ramp = WARMUP_RAMPS[Math.min(4, n)]!;
  } else {
    ramp = [
      [0.5, 5],
      [0.7, 3],
    ];
  }
  const floor = isBarbellLoaded(exercise) && exercise.compound ? minimumLoad(exercise, unit) : 0;
  const out: Array<{ massKg: number; reps: number }> = [];
  for (const [pct, reps] of ramp) {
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
