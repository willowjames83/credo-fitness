/**
 * Exercise classification shared by the volume audit, the generator, superset pairing, the time
 * model and progression: roles, movement planes, fatigue and station traits, and the default
 * progression mode for an exercise.
 */
import { getExercise, type CustomLookup } from "../catalog/exercises";
import type {
  ExerciseDefinition,
  ExerciseRole,
  ExperienceLevel,
  Id,
  ProgramExercise,
  ProgressionMode,
  TrainingEmphasis,
  TrainingGoal,
} from "../types";

export const ROLES: readonly ExerciseRole[] = ["primer", "power", "main", "secondary", "accessory", "core", "carry", "metcon"];

/** Session order: primer → power → main → secondary → accessory → core → carry → metcon. */
export function roleRank(r: ExerciseRole): number {
  return ROLES.indexOf(r);
}

/** Vertical pulls (the rest of the `pull` pattern that trains the back is horizontal). */
const VERTICAL_PULL = new Set<Id>([
  "pullup",
  "weighted_pullup",
  "chin_up",
  "assisted_pullup",
  "lat_pulldown",
  "band_lat_pulldown",
  "neutral_grip_pullup",
  "negative_pullup",
  "band_assisted_pullup",
  "single_arm_lat_pulldown",
  "scapular_pull_up",
  "straight_arm_pulldown",
  "band_straight_arm_pulldown",
]);

export type Plane = "push_horizontal" | "push_vertical" | "pull_horizontal" | "pull_vertical";

/** Plane of an upper-body push or pull; null for everything else. */
export function planeOf(def: ExerciseDefinition): Plane | null {
  if (def.id === "push_press" || def.id === "db_push_press") return "push_vertical";
  if (def.pattern === "push") return def.primaryMuscles[0] === "shoulders" ? "push_vertical" : "push_horizontal";
  if (def.pattern === "pull" || VERTICAL_PULL.has(def.id)) {
    if (def.tracking === "duration") return null; // hangs train grip, not a pulling plane
    return VERTICAL_PULL.has(def.id) ? "pull_vertical" : "pull_horizontal";
  }
  return null;
}

/**
 * Isolation work that pulls the shoulder blades back or the arm down — rear-delt flies, Y raises,
 * snow angels, straight-arm pulldowns. The catalogue files them as isolation, but they are exactly
 * what the "pull ≥ push" rule is for (the posterior shoulder against pressing), so they count as
 * pulling sets for that rule.
 */
const SCAPULAR_PULLS = new Set<Id>(["rear_delt_fly", "cable_rear_delt_fly", "reverse_snow_angel", "prone_y_raise", "incline_y_raise", "straight_arm_pulldown", "band_straight_arm_pulldown"]);

/** Counts as a pulling set for the pull ≥ push balance rule (a rope sled pull is hand-over-hand rowing). */
export function countsAsPull(def: ExerciseDefinition): boolean {
  return def.pattern === "pull" || SCAPULAR_PULLS.has(def.id) || def.id === "sled_pull";
}

/**
 * Conditioning rather than strength: runs and ergs, whatever their role. Their sets are distances,
 * so they never count as hard sets for a muscle.
 */
export function isCardio(def: Pick<ExerciseDefinition, "pattern">): boolean {
  return def.pattern === "cardio";
}

/** What a metcon set counts for: light, against the clock and stopped well short of failure. */
export const METCON_SET_CREDIT = 0.5;
/**
 * How much of a hard set one set is, by role: nothing for the primer, power work, runs and ergs;
 * half for the stations of a metcon; one for everything else.
 */
export function hardSetCredit(def: Pick<ExerciseDefinition, "pattern">, role: ExerciseRole | null | undefined): number {
  if (role === "primer" || role === "power" || isCardio(def)) return 0;
  return role === "metcon" ? METCON_SET_CREDIT : 1;
}

/** Core work that resists extension (planks, dead bugs, rollouts, McGill curl-up). */
const ANTI_EXTENSION = new Set<Id>([
  "plank",
  "dead_bug",
  "hollow_hold",
  "barbell_rollout",
  "bear_plank",
  "mcgill_curlup",
  "plank_shoulder_tap",
  "bird_dog",
  "copenhagen_plank",
  "mountain_climber",
]);

/** Bracing core work for the longevity balance rule: anti-rotation or anti-extension. */
export function isBracingCore(def: ExerciseDefinition): boolean {
  return (def.tags ?? []).includes("anti_rotation") || ANTI_EXTENSION.has(def.id);
}

export function isPower(def: ExerciseDefinition): boolean {
  return def.pattern === "power" || (def.tags ?? []).includes("power");
}

/**
 * Whether an exercise can fill a slot of this role. Power slots take only explosive, submaximal,
 * low-fatigue movements (`isPower`): a heavy strength lift such as a trap-bar deadlift is never a
 * power movement, however much the lifter likes it. Power movements in turn never fill a strength
 * slot (main, secondary or accessory work is about load and hard sets, not speed).
 */
export function suitsRole(def: ExerciseDefinition, role: ExerciseRole | undefined): boolean {
  if (role === "power") return isPower(def);
  if (role === "main" || role === "secondary" || role === "accessory") return !isPower(def);
  return true;
}

export function isUnilateralLower(def: ExerciseDefinition): boolean {
  return (
    (def.tags ?? []).includes("unilateral") &&
    ["lunge", "squat", "hinge"].includes(def.pattern) &&
    def.primaryMuscles.some((m) => ["quads", "glutes", "hamstrings"].includes(m))
  );
}

/** Loads heavily and in fine steps: barbell, trap bar or machine work (a main lift's natural home). */
export function loadsHeavy(def: Pick<ExerciseDefinition, "equipment">): boolean {
  return def.equipment.includes("barbell") || def.equipment.includes("trap_bar") || def.equipment.includes("machine");
}

/**
 * A favourite may take a slot held by `original` when the slot's role suits it (`suitsRole`) and,
 * for a main lift, when it loads as heavily: a dumbbell goblet squat does not replace a barbell
 * back squat as the day's main lift (it would cap the lift at whatever one dumbbell weighs); it
 * wins secondary and accessory slots instead. A main lift that is itself a dumbbell, kettlebell
 * or bodyweight lift can be replaced by any favourite of its kind.
 */
export function favoriteSuitsSlot(fav: ExerciseDefinition, original: Pick<ExerciseDefinition, "equipment">, role: ExerciseRole): boolean {
  if (!suitsRole(fav, role)) return false;
  return role !== "main" || !loadsHeavy(original) || loadsHeavy(fav);
}

/** How an exercise is loaded, for telling a real variation from a near-identical one. */
export type LoadingStyle = "barbell" | "machine" | "cable" | "free_weight" | "band" | "bodyweight";

export function loadingStyle(def: Pick<ExerciseDefinition, "equipment" | "tracking">): LoadingStyle {
  const eq = def.equipment;
  if (def.tracking === "bodyweight_reps" || def.tracking === "duration") {
    if (eq.includes("bands")) return "band";
    if (eq.includes("machine")) return "machine";
    return "bodyweight";
  }
  if (eq.includes("barbell") || eq.includes("trap_bar")) return "barbell";
  if (eq.includes("machine")) return "machine";
  if (eq.includes("cable")) return "cable";
  if (eq.includes("bands")) return "band";
  if (eq.some((e) => e === "dumbbell" || e === "kettlebell" || e === "medicine_ball")) return "free_weight";
  return "bodyweight";
}

/**
 * Two exercises that do the same job in one session (PROGRAMMING.md §3.3): same movement (pattern,
 * with scapular isolation counted as pulling), same plane, same loading style (barbell and
 * dumbbells count as one: free weights, and so do a bodyweight and a dumbbell split squat), same
 * bench angle, and the same lead muscle — push-up and
 * decline push-up, dumbbell row and renegade row, bench press and dumbbell bench press, curl and
 * hammer curl. Without external load every variation of a movement is the same movement (push-up,
 * decline and diamond push-ups), so bodyweight work only needs the movement and plane to match. A
 * real variation differs in one of these (or, with load, in being single-leg or single-arm):
 * bench press and incline dumbbell press, back squat and leg press, RDL and hip thrust, RDL and
 * single-leg RDL, lateral raise and rear-delt fly. Isolation work is defined by its muscle alone (a
 * machine and a dumbbell calf raise are the same job). Core, primer, power and carries are
 * never near-duplicates (they are chosen by function, not by muscle).
 */
export function nearDuplicate(a: ExerciseDefinition, b: ExerciseDefinition): boolean {
  if (a.id === b.id) return false;
  const skip = (d: ExerciseDefinition) => d.pattern === "core" || d.pattern === "carry" || isCardio(d) || isPower(d) || (d.tags ?? []).includes("mcgill");
  if (skip(a) || skip(b)) return false;
  const group = (d: ExerciseDefinition) => (countsAsPull(d) ? "pull" : d.pattern);
  if (group(a) !== group(b) || planeOf(a) !== planeOf(b)) return false;
  // Isolation work is defined by its muscle: two calf raises or two curls are one job whatever the implement.
  if (a.pattern === "isolation" && b.pattern === "isolation") return a.primaryMuscles[0] === b.primaryMuscles[0];
  // A barbell and a pair of dumbbells load a free compound lift the same way (bench press and
  // dumbbell bench press are one job); the angle tells them apart (bench press and incline press).
  const free = (s: LoadingStyle, d: ExerciseDefinition) => (s === "barbell" || (s === "bodyweight" && (d.pattern === "squat" || d.pattern === "lunge")) ? "free_weight" : s);
  const la = free(loadingStyle(a), a);
  if (la !== free(loadingStyle(b), b)) return false;
  if (la === "bodyweight" && a.pattern !== "isolation") return true;
  if (angleOf(a) !== angleOf(b)) return false;
  // With load, single-leg / single-arm work is a real variation of the bilateral lift (RDL and single-leg RDL).
  const uni = (d: ExerciseDefinition) => (d.tags ?? []).includes("unilateral");
  if (uni(a) !== uni(b)) return false;
  return a.primaryMuscles[0] === b.primaryMuscles[0];
}

/** Bench angle of a press or row, from the catalogue id (incline, decline or flat / unspecified). */
export function angleOf(def: Pick<ExerciseDefinition, "id">): "incline" | "decline" | "flat" {
  if (/incline|landmine/.test(def.id)) return "incline";
  if (/decline/.test(def.id)) return "decline";
  return "flat";
}

/**
 * Groups of near-identical exercises in one session (connected by `nearDuplicate`), largest
 * first; only groups of two or more. Two is redundant, three is an audit error.
 */
export function redundantGroups(defs: readonly ExerciseDefinition[], same: (a: ExerciseDefinition, b: ExerciseDefinition) => boolean = nearDuplicate): ExerciseDefinition[][] {
  const seen = new Set<number>();
  const groups: ExerciseDefinition[][] = [];
  for (let i = 0; i < defs.length; i++) {
    if (seen.has(i)) continue;
    const comp = [i];
    seen.add(i);
    for (let k = 0; k < comp.length; k++) {
      for (let j = 0; j < defs.length; j++) {
        if (!seen.has(j) && same(defs[comp[k]!]!, defs[j]!)) {
          seen.add(j);
          comp.push(j);
        }
      }
    }
    if (comp.length >= 2) groups.push(comp.map((x) => defs[x]!));
  }
  return groups.sort((x, y) => y.length - x.length);
}

/** Heavy spinal (axial) loading: barbell squats and hinges, trap-bar work. Never paired together. */
export function isAxiallyLoaded(def: ExerciseDefinition): boolean {
  if (!(def.pattern === "squat" || def.pattern === "hinge" || def.pattern === "lunge")) return false;
  if (def.equipment.includes("trap_bar")) return true;
  if (def.equipment.includes("barbell") && def.compound && def.id !== "hip_thrust" && def.id !== "landmine_squat") return true;
  return false;
}

/** Lifts limited by grip: deadlift family, heavy pulls, carries, hangs. Never paired together. */
export function isGripLimited(def: ExerciseDefinition): boolean {
  if ((def.tags ?? []).includes("grip")) return def.pattern !== "isolation" || def.id === "shrug" || def.id === "db_shrug";
  if (def.pattern === "carry") return def.id !== "sled_push";
  if (def.pattern === "pull" && def.compound) return true;
  return false;
}

/** Where an exercise is done, for "practical at one station" pairing. */
export type Station = "barbell" | "machine" | "cable" | "free" | "floor";

export function stationOf(def: ExerciseDefinition): Station {
  if (def.equipment.includes("barbell") || def.equipment.includes("trap_bar") || def.equipment.includes("rack")) return "barbell";
  if (def.equipment.some((e) => e === "machine" || e === "rower" || e === "ski_erg" || e === "sled")) return "machine";
  if (def.equipment.includes("cable")) return "cable";
  if (def.equipment.some((e) => e === "dumbbell" || e === "kettlebell" || e === "medicine_ball" || e === "bands")) return "free";
  return "floor";
}

/** Upper / lower / core classification for pairing and splits. */
export function bodyHalf(def: ExerciseDefinition): "upper" | "lower" | "core" {
  if (def.pattern === "core") return "core";
  if (def.pattern === "carry") return "core";
  const lower = ["quads", "hamstrings", "glutes", "calves"];
  const lowerHits = def.primaryMuscles.filter((m) => lower.includes(m)).length;
  return lowerHits * 2 >= def.primaryMuscles.length && lowerHits > 0 ? "lower" : "upper";
}

/**
 * Role of a program exercise that does not say: McGill drills at the start are the primer,
 * then by pattern and position — the first one or two big compounds of the day are main lifts.
 */
export function inferRole(exercises: readonly ProgramExercise[], index: number, custom?: CustomLookup): ExerciseRole {
  const pe = exercises[index]!;
  if (pe.role) return pe.role;
  const def = getExercise(pe.exerciseId, custom);
  if (!def) return "accessory";
  const leadingPrimer = exercises.slice(0, index + 1).every((e) => {
    const d = getExercise(e.exerciseId, custom);
    return !!d && (d.tags ?? []).includes("mcgill");
  });
  if (leadingPrimer) return "primer";
  if (def.pattern === "carry") return "carry";
  if (isCardio(def)) return "metcon";
  if (isPower(def)) return "power";
  if (def.pattern === "core") return def.compound && def.tracking === "weight_reps" ? "secondary" : "core";
  if (!def.compound || def.pattern === "isolation") return "accessory";
  if (def.tracking !== "weight_reps" && def.tracking !== "bodyweight_reps") return "accessory";
  // Main: one of the first two loaded compounds of the day.
  let compoundsBefore = 0;
  for (let i = 0; i < index; i++) {
    const d = getExercise(exercises[i]!.exerciseId, custom);
    if (d && d.compound && ["push", "pull", "squat", "hinge", "lunge"].includes(d.pattern)) compoundsBefore++;
  }
  if (compoundsBefore < 2 && (def.staple || def.equipment.includes("barbell") || def.equipment.includes("trap_bar") || compoundsBefore === 0)) return "main";
  return "secondary";
}

/** Default training emphasis for a goal. */
export function emphasisForGoal(goal: TrainingGoal): TrainingEmphasis {
  // Racing: the metcons already train high reps for time, so the lifts go heavy and low.
  if (goal === "increase_strength" || goal === "hyrox") return "strength";
  if (goal === "build_muscle") return "hypertrophy";
  return "balanced";
}

/**
 * Progression mode chosen per exercise (§3.4): reps → load for bodyweight reps, time/distance for
 * holds and carries, linear for beginners' main lifts. Main lifts with fine increments (barbell,
 * trap bar, machine): top set + back-offs with a strength emphasis and for advanced lifters with
 * a balanced one; double progression with a hypertrophy emphasis and for intermediates with a
 * balanced one (the spec lists intermediates' main lifts under both; the emphasis decides).
 * Everything else: double progression.
 */
export function progressionModeFor(
  def: ExerciseDefinition,
  role: ExerciseRole,
  experience: ExperienceLevel,
  emphasis: TrainingEmphasis = "balanced",
): ProgressionMode {
  if (def.tracking === "duration" || def.tracking === "carry") return "time_distance";
  if (def.tracking === "bodyweight_reps") return "reps_to_load";
  if (role === "main") {
    if (experience === "beginner") return "linear";
    const fineIncrements = def.equipment.includes("barbell") || def.equipment.includes("trap_bar") || def.equipment.includes("machine");
    if (emphasis === "hypertrophy" || !fineIncrements) return "double";
    if (emphasis === "balanced" && experience === "intermediate") return "double";
    return "top_set";
  }
  return "double";
}
