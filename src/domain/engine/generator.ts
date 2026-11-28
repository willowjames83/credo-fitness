/**
 * Rule-based adaptive program generator (PROGRAMMING.md §3.3 and "Lifter preferences").
 *
 *  1. Split from days/week and the split preference (2/3/4 days are first-class).
 *  2. Each day is a template: anchors (the primer for longevity, the day's main lifts, the carry
 *     and a weekly power movement where the goal calls for them) and an ordered pool of slots.
 *     The anchors are elastic: in short sessions the longevity work rotates across the week (the
 *     full McGill primer on one or two days, one primer movement on the others; carry and power
 *     on alternate days) and a 30-minute day keeps one main and one secondary lift.
 *  3. Remaining slots are filled by weekly volume deficit: round-robin over the days, each day
 *     takes the slot whose muscles are furthest below their weekly target, counting what the
 *     other days already provide (secondary muscles included).
 *  4. Requirements (coverage, longevity basics, balance, minimum dose) are repaired, then every
 *     day is fitted to the session length (±10%) by the time model, then a local search
 *     rebalances the week against the volume bands inside the time each day has: it trims direct
 *     work for muscles already in band from indirect work, spends the time on muscles below their
 *     target, and keeps pull ≥ push and hinge ≈ squat + lunge.
 *  5. The result must pass its own audit; whatever is left is repaired at the end.
 *
 * Favourites dominate: a favourite that fits a slot (available, the slot's pattern and muscles,
 * not already in the session) always wins it — over the difficulty filter, staples and the
 * preference lists — and slots a favourite fits are filled first. Among fitting favourites the
 * least used this week, then the least recently trained, wins. Avoided exercises never appear.
 */
import { ALL_MUSCLE_GROUPS, EXERCISES, difficultyRank, getExercise, isAvailable } from "../catalog/exercises";
import type {
  Equipment,
  ExerciseDefinition,
  ExerciseRole,
  GymProfile,
  Id,
  MovementPattern,
  MuscleGroup,
  Preferences,
  Profile,
  Program,
  ProgramDay,
  ProgramExercise,
  RepRangePreference,
  SplitPreference,
  SupersetStyle,
  Timestamp,
  TrainingEmphasis,
} from "../types";
import { ageFrom } from "../units";
import type { ExercisePreferences } from "../selectors/exercises";
import { countsAsPull, emphasisForGoal, isBracingCore, isPower, isUnilateralLower, loadsHeavy, nearDuplicate, progressionModeFor, loadingStyle, planeOf, redundantGroups, roleRank, stationOf, suitsRole } from "./roles";
import { applySupersetStyle, supersetStyleOf } from "./supersets";
import { estimateSessionMinutes, setSeconds, transitionSeconds } from "./time";
import {
  INDIRECT_MUSCLES,
  MAJOR_MUSCLES,
  MIN_EFFECTIVE_SETS,
  SESSION_SET_SOFT_CAP,
  auditProgram,
  creditSets,
  volumeTargets,
  zeroMuscles,
  type ProgramAudit,
} from "./volume";
import { defaultRepRange, repRangeFor } from "./weights";

/** Rationale on a ProgramExercise / WorkoutExercise chosen because the user favourited it. */
export const FAVORITE_RATIONALE = "Because it's a favourite";

/** Weeks of training before each deload week (owner rule: deload after six weeks). */
export const DEFAULT_BLOCK_WEEKS = 6;

/** Sessions up to this long are "compact": one main + one secondary lift, two hard sets, longevity work rotated. */
export const COMPACT_SESSION_MINUTES = 35;
/** Sessions up to this long rotate the full primer and the carry across the week. */
export const BRIEF_SESSION_MINUTES = 50;

/**
 * Most strength exercises (everything but the primer and the power movement) one session holds
 * (PROGRAMMING.md §3.3): a coach writes five to eight movements with three or four sets on the
 * ones that matter, not eleven movements of two sets. Roughly one exercise per seven or eight
 * minutes of straight sets — 5 at 30 minutes, 7 at 60, 9 at 90 — and one more for each of: a day
 * built from supersets (a pair costs little more time than one exercise), a hypertrophy emphasis
 * (shorter rests, and every muscle wants direct work) and a two-day week (each session covers the
 * whole body). Never more than 6 at 30 minutes, 7 at 45, 8 at 60 and 9 beyond.
 */
export function exerciseCapFor(sessionMinutes: number, style: SupersetStyle = "none", daysPerWeek = 3, emphasis: TrainingEmphasis = "balanced"): number {
  const band = sessionMinutes <= 30 ? 0 : sessionMinutes <= 45 ? 1 : sessionMinutes <= 60 ? 2 : sessionMinutes <= 75 ? 3 : 4;
  const bonus = (style === "mostly" ? 1 : 0) + (emphasis === "hypertrophy" ? 1 : 0) + (daysPerWeek <= 2 ? 1 : 0);
  return Math.min(6 + Math.min(band, 3), 5 + band + bonus);
}

/**
 * Past the compact length, at most a third of a session's strength exercises (main, secondary and
 * accessory work; core and carries are finishers) are two-set fragments (`isFragment`): two sets
 * is the minimum dose, the shape of a 30-minute day, not of an hour. Returns how many fragments a
 * day of `work` strength exercises may hold.
 */
export function twoSetAllowance(work: number): number {
  return Math.ceil(work / 3);
}

/**
 * A two-set exercise is a fragment unless its lead muscle is trained in four or more sessions a
 * week: then two or three sets a session is the right dose (a weekly 10 over four days is 2.5).
 * The search prices every fragment; the bar it must clear (`twoSetAllowance` + 1 in the audit
 * matrices) counts only the big movers (`BIG_MOVERS`), the lifts that matter: two sets of curls or
 * calf raises to finish a session is normal.
 */
export function isFragment(sets: number, sessionsForMuscle: number): boolean {
  return sets <= 2 && sessionsForMuscle <= 3;
}
/** The muscles whose lifts get three or four sets in a coach's session. */
export const BIG_MOVERS: ReadonlySet<MuscleGroup> = new Set(["chest", "back", "shoulders", "quads", "hamstrings", "glutes"]);

type Role = ExerciseRole;

interface Slot {
  key: string;
  role: Role;
  patterns: MovementPattern[];
  /** Candidate must train at least one of these as a primary muscle. */
  muscles: MuscleGroup[];
  prefer: Id[];
}

const P = {
  squatMain: ["back_squat", "front_squat", "goblet_squat", "kb_goblet_squat", "leg_press", "hack_squat", "bodyweight_squat"],
  squatSecondary: ["front_squat", "leg_press", "goblet_squat", "hack_squat", "kb_goblet_squat", "box_squat", "heel_elevated_goblet_squat", "bodyweight_squat"],
  hingeMain: ["trap_bar_deadlift", "deadlift", "rdl", "db_rdl", "kb_deadlift", "hip_thrust", "single_leg_glute_bridge"],
  hingeSecondary: ["rdl", "db_rdl", "single_leg_rdl", "hip_thrust", "kb_deadlift", "b_stance_rdl", "good_morning", "cable_pull_through", "band_pull_through", "single_leg_glute_bridge", "glute_bridge"],
  pushHorizMain: ["bench_press", "db_bench_press", "incline_db_press", "machine_chest_press", "db_floor_press", "push_up", "band_chest_press"],
  pushHorizSecondary: ["incline_db_press", "incline_bench", "db_bench_press", "machine_chest_press", "dip", "db_floor_press", "decline_push_up", "push_up", "band_chest_press"],
  pushVert: ["ohp", "db_ohp", "landmine_press", "half_kneeling_db_press", "machine_shoulder_press", "seated_db_shoulder_press", "kb_press", "band_overhead_press", "pike_push_up"],
  pullHoriz: ["barbell_row", "chest_supported_row", "db_row", "cable_row", "machine_row", "db_bent_over_row", "kb_row", "inverted_row", "table_row", "band_row", "doorway_row"],
  pullHorizSecondary: ["cable_row", "chest_supported_row", "db_row", "machine_row", "db_bent_over_row", "kb_row", "inverted_row", "table_row", "band_row", "doorway_row"],
  pullVert: ["pullup", "chin_up", "lat_pulldown", "assisted_pullup", "band_assisted_pullup", "band_lat_pulldown", "negative_pullup"],
  lunge: ["bulgarian_split_squat", "reverse_lunge", "walking_lunge", "step_up", "split_squat", "ffe_split_squat", "lateral_lunge", "cossack_squat"],
  hamIso: ["leg_curl", "slider_leg_curl", "nordic_curl", "band_leg_curl", "single_leg_rdl", "single_leg_glute_bridge"],
  quadIso: ["leg_extension", "leg_press", "split_squat", "heel_elevated_goblet_squat", "wall_sit"],
  glutes: ["hip_thrust", "single_leg_glute_bridge", "glute_bridge", "cable_pull_through", "hip_abduction", "monster_walk", "band_pull_through", "frog_pump"],
  calves: ["calf_raise", "seated_calf_raise", "db_calf_raise", "single_leg_calf_raise"],
  shoulderIso: ["lateral_raise", "cable_lateral_raise", "band_lateral_raise"],
  rearDelt: ["face_pull", "rear_delt_fly", "band_face_pull", "band_pull_apart", "prone_y_raise", "reverse_snow_angel"],
  biceps: ["db_curl", "hammer_curl", "barbell_curl", "cable_curl", "incline_db_curl", "band_curl", "doorway_curl", "towel_curl_iso"],
  triceps: ["tricep_pushdown", "overhead_tricep_ext", "skull_crusher", "db_skull_crusher", "db_kickback", "band_tricep_extension", "diamond_push_up", "bench_dip"],
  chestFly: ["cable_fly", "db_fly", "pec_deck", "low_to_high_cable_fly"],
  core: ["pallof_press", "band_pallof_press", "dead_bug", "hanging_knee_raise", "plank", "cable_woodchop", "plank_shoulder_tap", "hollow_hold", "side_plank"],
  carry: ["farmer_carry", "kb_farmer_carry", "trap_bar_carry", "suitcase_carry", "kb_rack_carry", "farmer_march", "bear_crawl"],
  power: ["kettlebell_swing", "med_ball_slam", "med_ball_chest_pass", "box_jump", "jump_squat", "db_push_press", "broad_jump", "kb_clean", "clap_push_up", "skater_jump"],
  powerOlder: ["med_ball_chest_pass", "kettlebell_swing", "med_ball_slam", "db_push_press", "box_jump", "jump_squat", "skater_jump"],
  traps: ["shrug", "db_shrug", "trap_bar_shrug", "prone_y_raise"],
  grip: ["wrist_curl", "reverse_curl", "dead_hang", "towel_wring", "plate_pinch", "reverse_wrist_curl"],
} as const satisfies Record<string, readonly Id[]>;

const s = (key: keyof typeof P, role: Role, patterns: MovementPattern[], muscles: MuscleGroup[], k?: string): Slot => ({
  key: k ?? key,
  role,
  patterns,
  muscles,
  prefer: [...P[key]],
});

const SQUAT_MAIN = s("squatMain", "main", ["squat"], ["quads", "glutes"]);
const SQUAT_SEC = s("squatSecondary", "secondary", ["squat", "lunge"], ["quads", "glutes"]);
const SQUAT_SEC_MAIN = { ...SQUAT_SEC, key: "squatSecondaryMain", role: "main" as Role };
const HINGE_MAIN = s("hingeMain", "main", ["hinge"], ["hamstrings", "glutes", "back"]);
const HINGE_SEC = s("hingeSecondary", "secondary", ["hinge"], ["hamstrings", "glutes"]);
const PUSH_H = s("pushHorizMain", "main", ["push"], ["chest"]);
const PUSH_H2 = s("pushHorizSecondary", "secondary", ["push"], ["chest"]);
const PUSH_V = s("pushVert", "secondary", ["push"], ["shoulders"]);
const PUSH_V_MAIN: Slot = { ...PUSH_V, key: "pushVertMain", role: "main" };
const PULL_H = s("pullHoriz", "secondary", ["pull"], ["back"]);
const PULL_H_MAIN: Slot = { ...PULL_H, key: "pullHorizMain", role: "main" };
const PULL_H2 = s("pullHorizSecondary", "secondary", ["pull"], ["back"]);
const PULL_V = s("pullVert", "secondary", ["pull"], ["back"]);
const PULL_V_MAIN: Slot = { ...PULL_V, key: "pullVertMain", role: "main" };
const LUNGE = s("lunge", "secondary", ["lunge"], ["quads", "glutes"]);
const HAM = s("hamIso", "accessory", ["isolation", "hinge"], ["hamstrings"]);
const QUAD = s("quadIso", "accessory", ["isolation", "squat", "lunge"], ["quads"]);
const GLUTE = s("glutes", "accessory", ["hinge", "isolation", "lunge"], ["glutes"]);
const CALF = s("calves", "accessory", ["isolation"], ["calves"]);
const DELT = s("shoulderIso", "accessory", ["isolation"], ["shoulders"]);
const REAR = s("rearDelt", "accessory", ["pull", "isolation"], ["shoulders", "traps"]);
/** Rear-delt and upper-back pulling (face pulls, pull-aparts): pulling volume without more rows. */
const REAR_PULL: Slot = { ...REAR, key: "rear_pull", prefer: ["face_pull", "band_face_pull", "band_pull_apart", "rear_delt_fly", "cable_rear_delt_fly", "reverse_snow_angel", "prone_y_raise"] };
const BI = s("biceps", "accessory", ["isolation"], ["biceps"]);
const TRI = s("triceps", "accessory", ["isolation", "push"], ["triceps"]);
const FLY = s("chestFly", "accessory", ["isolation"], ["chest"]);
const CORE = s("core", "core", ["core"], ["core"]);
const CARRY = s("carry", "carry", ["carry"], ["forearms", "traps", "core"]);
const POWER = s("power", "power", ["power", "hinge"], ["glutes", "hamstrings", "quads", "chest", "core", "shoulders"]);
const POWER_OLDER = s("powerOlder", "power", ["power", "hinge"], ["glutes", "hamstrings", "quads", "chest", "core", "shoulders"], "power");
/** Upper-body power for a day without legs: throws and push presses. */
const POWER_UPPER: Slot = { key: "power", role: "power", patterns: ["power"], muscles: ["chest", "shoulders", "core"], prefer: ["med_ball_chest_pass", "db_push_press", "med_ball_slam", "clap_push_up", "push_press"] };
const TRAPS = s("traps", "accessory", ["isolation"], ["traps"]);
/** Grip work, only where grip has no other training (bodyweight-only gyms). */
const GRIP = s("grip", "accessory", ["isolation", "pull"], ["forearms"]);
/** Slots that bring a muscle up to the minimum effective dose, by muscle. */
const FLOOR_SLOTS: Slot[] = [CALF, BI, TRI, GRIP, TRAPS, REAR, DELT, CORE, HAM, QUAD, GLUTE, PULL_H2, PUSH_H2];
const sec = (sl: Slot, k: string): Slot => ({ ...sl, key: k });
const CORE_B: Slot = { ...CORE, key: "core_b", prefer: ["dead_bug", "plank", "side_plank", "bird_dog", "band_pallof_press", "plank_shoulder_tap", "bear_plank"] };
const SL_HINGE: Slot = { ...HINGE_SEC, key: "sl_hinge", prefer: ["single_leg_rdl", "b_stance_rdl", "single_leg_glute_bridge", "kb_single_leg_deadlift", "split_squat"] };

export interface DayTemplate {
  label: string;
  /** Main lifts, always placed. */
  anchors: Slot[];
  /** Candidate slots in priority order. */
  slots: Slot[];
  /** Lower-body-heavy day (gets the carry and power on non-full-body splits). */
  lower: boolean;
}

// Anchors: main lifts first, then the secondary compounds every such day needs (a full-body day
// always pushes, pulls, squats or hinges). Slots: the pool the volume-deficit fill draws from.
const FULL_A: DayTemplate = { label: "Full Body A", lower: true, anchors: [SQUAT_MAIN, PUSH_H, PULL_H], slots: [HINGE_SEC, sec(PUSH_H2, "push2"), PULL_V, LUNGE, PUSH_V, REAR, BI, TRI, HAM, CALF, DELT, CORE, GLUTE, FLY, TRAPS, GRIP] };
const FULL_B: DayTemplate = { label: "Full Body B", lower: true, anchors: [HINGE_MAIN, PULL_V_MAIN, PUSH_V], slots: [PUSH_H2, LUNGE, PULL_H2, QUAD, HAM, DELT, BI, TRI, CALF, REAR, CORE, GLUTE, FLY, TRAPS, GRIP] };
const FULL_C: DayTemplate = { label: "Full Body C", lower: true, anchors: [SQUAT_SEC_MAIN, PULL_H_MAIN, PUSH_H2], slots: [HINGE_SEC, LUNGE, PULL_V, sec(PUSH_V, "pushv2"), GLUTE, DELT, TRI, BI, CALF, REAR, HAM, CORE, FLY, TRAPS, GRIP] };
const FULL_D: DayTemplate = { label: "Full Body D", lower: true, anchors: [{ ...HINGE_SEC, key: "hingeSecMain", role: "main" }, PUSH_V_MAIN, PULL_V], slots: [PUSH_H2, PULL_H2, LUNGE, QUAD, BI, TRI, DELT, CALF, REAR, GLUTE, CORE, FLY, TRAPS, GRIP] };
const UPPER_A: DayTemplate = { label: "Upper A", lower: false, anchors: [PUSH_H, PULL_H_MAIN, PULL_V], slots: [PUSH_V, DELT, TRI, BI, REAR, sec(PUSH_H2, "push2"), sec(PULL_H2, "pull2"), FLY, TRAPS, CORE, GRIP] };
const UPPER_B: DayTemplate = { label: "Upper B", lower: false, anchors: [PUSH_V_MAIN, PULL_V_MAIN, PULL_H2], slots: [PUSH_H2, REAR, BI, TRI, DELT, sec(PULL_H, "pull3"), FLY, TRAPS, CORE, GRIP] };
const LOWER_A: DayTemplate = { label: "Lower A", lower: true, anchors: [SQUAT_MAIN, HINGE_SEC], slots: [LUNGE, HAM, CALF, GLUTE, QUAD, CORE] };
const LOWER_B: DayTemplate = { label: "Lower B", lower: true, anchors: [HINGE_MAIN, LUNGE], slots: [SQUAT_SEC, QUAD, HAM, GLUTE, CALF, CORE] };
const PUSH_DAY: DayTemplate = { label: "Push", lower: false, anchors: [PUSH_H, PUSH_V], slots: [PUSH_H2, DELT, TRI, sec(TRI, "triceps2"), sec(DELT, "delts2"), FLY, CORE, CALF] };
const PULL_DAY: DayTemplate = { label: "Pull", lower: false, anchors: [PULL_H_MAIN, PULL_V], slots: [PULL_H2, REAR, BI, TRAPS, sec(BI, "biceps2"), CORE, CALF, GRIP] };
const LEGS: DayTemplate = { label: "Legs", lower: true, anchors: [SQUAT_MAIN, HINGE_SEC], slots: [LUNGE, QUAD, HAM, GLUTE, CALF, CORE] };
/** Push + knee-dominant lower body (squat, lunge, quads). */
const PUSH_KNEE: DayTemplate = { label: "Push + Squat", lower: true, anchors: [SQUAT_MAIN, PUSH_H, PUSH_V], slots: [LUNGE, QUAD, PUSH_H2, DELT, TRI, CALF, sec(TRI, "triceps2"), FLY, CORE] };
/** Pull + hip-dominant lower body (hinge, hamstrings, glutes). */
const PULL_HIP: DayTemplate = { label: "Pull + Hinge", lower: true, anchors: [HINGE_MAIN, PULL_H_MAIN, PULL_V], slots: [HAM, GLUTE, REAR, BI, PULL_H2, TRAPS, sec(BI, "biceps2"), CORE, CALF, GRIP] };

export interface SplitPlan {
  name: string;
  /** The resolved split. */
  split: Exclude<SplitPreference, "auto">;
  days: DayTemplate[];
}

const relabel = (t: DayTemplate, label: string): DayTemplate => ({ ...t, label });

/**
 * Split for a day count and preference. "auto" (default): 2–3 days full body, 4 upper/lower,
 * 5 upper/lower + push/pull/legs, 6 push/pull/legs ×2. For "push_pull", knee-dominant lower
 * body goes with pushing and hip-dominant with pulling (the usual convention: squats and lunges
 * load the quads like presses load the front; hinges load the posterior chain like rows).
 */
export function splitFor(daysPerWeek: number, split: SplitPreference = "auto"): SplitPlan {
  const n = Math.max(1, Math.min(6, Math.round(daysPerWeek)));
  const want: Exclude<SplitPreference, "auto"> =
    split !== "auto" ? split : n <= 3 ? "full_body" : n === 4 ? "upper_lower" : n === 5 ? "upper_lower" : "push_pull_legs";
  const fb = [FULL_A, FULL_B, FULL_C, FULL_D, relabel(FULL_A, "Full Body E"), relabel(FULL_B, "Full Body F")];
  switch (want) {
    case "full_body":
      if (n === 2) return { name: "Full Body", split: want, days: [FULL_A, FULL_B] };
      return { name: "Full Body", split: want, days: fb.slice(0, n) };
    case "upper_lower": {
      if (n === 2) return { name: "Upper/Lower", split: want, days: [relabel(UPPER_A, "Upper"), relabel(LOWER_A, "Lower")] };
      if (n === 3) return { name: "Upper/Lower/Full", split: want, days: [relabel(UPPER_A, "Upper"), relabel(LOWER_A, "Lower"), relabel(FULL_C, "Full Body")] };
      if (n === 5 && split === "auto") return { name: "Upper/Lower + Push/Pull/Legs", split: want, days: [UPPER_A, LOWER_A, PUSH_DAY, PULL_DAY, LEGS] };
      const cyc = [UPPER_A, LOWER_A, UPPER_B, LOWER_B, relabel(UPPER_A, "Upper C"), relabel(LOWER_A, "Lower C")];
      const days = cyc.slice(0, n);
      if (n === 5) days[4] = relabel(FULL_C, "Full Body");
      return { name: "Upper/Lower", split: want, days };
    }
    case "push_pull": {
      const cyc = [PUSH_KNEE, PULL_HIP, relabel(PUSH_KNEE, "Push + Squat B"), relabel(PULL_HIP, "Pull + Hinge B"), relabel(PUSH_KNEE, "Push + Squat C"), relabel(PULL_HIP, "Pull + Hinge C")];
      const days = cyc.slice(0, n);
      if (n === 3) days[2] = relabel(FULL_C, "Full Body");
      if (n === 5) days[4] = relabel(FULL_C, "Full Body");
      return { name: "Push/Pull", split: want, days };
    }
    case "push_pull_legs": {
      if (n === 2) return splitFor(2, "push_pull");
      if (n === 3) return { name: "Push/Pull/Legs", split: want, days: [PUSH_DAY, PULL_DAY, LEGS] };
      if (n === 4) return { name: "Push/Pull/Legs + Full", split: want, days: [PUSH_DAY, PULL_DAY, LEGS, relabel(FULL_B, "Full Body")] };
      if (n === 5) return { name: "Push/Pull/Legs + Upper/Lower", split: want, days: [PUSH_DAY, PULL_DAY, LEGS, UPPER_B, LOWER_B] };
      return {
        name: "Push/Pull/Legs",
        split: want,
        days: [PUSH_DAY, PULL_DAY, LEGS, relabel(PUSH_DAY, "Push B"), relabel(PULL_DAY, "Pull B"), { ...LEGS, label: "Legs B", anchors: [HINGE_MAIN], slots: [SQUAT_SEC, LUNGE, QUAD, HAM, GLUTE, CALF, CORE] }],
      };
    }
  }
}

/** First engine's exercise count (~8 minutes per exercise). Kept for compatibility; the generator now uses the time model. */
export function exerciseCountFor(sessionMinutes: number): number {
  return Math.max(2, Math.floor(sessionMinutes / 8));
}

const MCGILL_IDS = ["bird_dog", "mcgill_curlup", "side_plank"] as const;

export interface GenerateOptions {
  /** createdAt/updatedAt. Defaults to `preferences.updatedAt` so the function stays pure. */
  now?: Timestamp;
  id?: Id;
  /** Favourites, avoided exercises and last-used times (see `exercisePreferences`). */
  exercisePrefs?: ExercisePreferences;
}

/** Preference list, then every catalogue exercise that fits the slot (compounds first). Cached per slot. */
const CANDIDATES = new Map<string, ExerciseDefinition[]>();
const CANDIDATES_BY_SLOT = new WeakMap<Slot, ExerciseDefinition[]>();
function candidatesFor(slot: Slot): ExerciseDefinition[] {
  const hit = CANDIDATES_BY_SLOT.get(slot);
  if (hit) return hit;
  const key = `${slot.key}|${slot.patterns.join(",")}|${slot.muscles.join(",")}|${slot.prefer.join(",")}`;
  let c = CANDIDATES.get(key);
  CANDIDATES_BY_SLOT.set(slot, (c ??= buildCandidates(slot)));
  CANDIDATES.set(key, c);
  return c;
}
function buildCandidates(slot: Slot): ExerciseDefinition[] {
  const fits = (def: ExerciseDefinition) => slot.patterns.includes(def.pattern) && def.primaryMuscles.some((m) => slot.muscles.includes(m)) && suitsRole(def, slot.role);
  // Outside the preference list: compounds first, loaded before unloaded (a slot with no pull-up bar
  // falls back to a dumbbell row before a door-frame row), then by name.
  const loaded = (d: ExerciseDefinition) => Number(d.tracking === "weight_reps");
  // A slot whose preferred options share a plane (pull-ups and pulldowns) falls back only within it:
  // with no bar, cable or band the vertical-pull slot stays empty rather than becoming a third row.
  const planes = new Set(slot.prefer.map((pid) => getExercise(pid)).filter((d): d is ExerciseDefinition => !!d).map(planeOf));
  const plane = planes.size === 1 ? [...planes][0]! : null;
  const fallback = EXERCISES.filter((d) => fits(d) && (!plane || planeOf(d) === plane)).sort((a, b) => Number(b.compound) - Number(a.compound) || loaded(b) - loaded(a) || a.name.localeCompare(b.name));
  const ordered = [...slot.prefer.map((pid) => getExercise(pid)).filter((d): d is ExerciseDefinition => !!d && suitsRole(d, slot.role)), ...fallback];
  const seen = new Set<Id>();
  return ordered.filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true)));
}

// Local alias so the exported signature reads naturally.
type Pick_<T, K extends keyof T> = { [P in K]: T[P] };

export type GeneratorProfile = Pick_<Profile, "experience" | "goal"> & Partial<Pick_<Profile, "birthYear">>;
export type GeneratorPreferences = Pick_<Preferences, "daysPerWeek" | "sessionMinutes" | "enableSupersets" | "focusMuscles" | "excludeMuscles" | "updatedAt"> &
  Partial<Pick_<Preferences, "supersetStyle" | "split" | "emphasis" | "repRange">>;

export interface GenerationReport {
  program: Program;
  audit: ProgramAudit;
  dayMinutes: number[];
  /** Time held weekly volume below a major muscle's band: the plan is a minimum-dose plan. */
  minimumDose: boolean;
  /** A day came in under the session length because more sets would exceed the volume bands. */
  shortDays: boolean;
  /** Lines added to the summary. */
  notes: string[];
  /** Major muscles below their band (the reason for a minimum-dose plan). Optional, additive. */
  belowBand?: MuscleGroup[];
  /** Day labels with the full McGill primer when it rotates across the week. Optional, additive. */
  fullPrimerDays?: string[];
}

interface PickItem {
  def: ExerciseDefinition;
  role: Role;
  slotKey: string;
  slot: Slot | null;
  focus: boolean;
  favorite: boolean;
  sets: number;
  restS: number;
  order: number;
  /** A day anchor (main lift or the day's essential compound): never dropped by the volume search. */
  anchor: boolean;
}

interface DayState {
  tpl: DayTemplate;
  picks: PickItem[];
  used: Set<Id>;
  slots: Slot[];
  closed: boolean;
  /** Pairing style for this day ("some" escalates to "mostly" when time binds). */
  style: SupersetStyle;
  /** A compound pair may take an isolation third member (time binds). */
  triSets: boolean;
}

const REGION_ORDER: MuscleGroup[] = ["quads", "glutes", "hamstrings", "back", "chest", "shoulders", "traps", "triceps", "biceps", "forearms", "calves", "core"];
function largestMuscleRank(def: ExerciseDefinition): number {
  return Math.min(...def.primaryMuscles.map((m) => REGION_ORDER.indexOf(m)));
}

export function generateProgram(profile: GeneratorProfile, preferences: GeneratorPreferences, gym: GymProfile | readonly Equipment[], opts: GenerateOptions = {}): Program {
  return generateProgramWithReport(profile, preferences, gym, opts).program;
}

/** `generateProgram` plus its audit and how the time fit went. */
export function generateProgramWithReport(
  profile: GeneratorProfile,
  preferences: GeneratorPreferences,
  gym: GymProfile | readonly Equipment[],
  opts: GenerateOptions = {},
): GenerationReport {
  const equipment: readonly Equipment[] = Array.isArray(gym) ? gym : (gym as GymProfile).equipment;
  const now = opts.now ?? preferences.updatedAt;
  const id = opts.id ?? "adaptive";
  const exp = profile.experience;
  const goal = profile.goal;
  const age = profile.birthYear != null ? Math.max(0, ageFrom(profile.birthYear, now)) : 0;
  const emphasis: TrainingEmphasis = preferences.emphasis ?? emphasisForGoal(goal);
  const repRange: RepRangePreference = preferences.repRange ?? defaultRepRange(emphasis);
  const style = supersetStyleOf(preferences);
  const longevity = goal === "longevity";
  const healthGoal = goal === "longevity" || goal === "general_fitness";
  const minutes = preferences.sessionMinutes;
  const compact = minutes <= COMPACT_SESSION_MINUTES;
  const brief = minutes <= BRIEF_SESSION_MINUTES;
  const exclude = new Set(preferences.excludeMuscles);
  const focus = preferences.focusMuscles.filter((m) => !exclude.has(m)).slice(0, 2);
  const plan = splitFor(preferences.daysPerWeek, preferences.split ?? "auto");
  const targets = volumeTargets({ goal, experience: exp, emphasis, focusMuscles: focus, excludeMuscles: [...exclude] });
  const avoid = new Set(opts.exercisePrefs?.avoid ?? []);
  const favorites = (opts.exercisePrefs?.favorites ?? [])
    .filter((fid) => !avoid.has(fid))
    .map((fid) => getExercise(fid))
    .filter((d): d is ExerciseDefinition => !!d);
  const lastUsed = opts.exercisePrefs?.lastUsed;
  const weekUses = new Map<Id, number>();
  let order = 0;

  const usable = (def: ExerciseDefinition, maxRank: number) =>
    !avoid.has(def.id) && isAvailable(def, equipment) && difficultyRank(def.difficulty) <= maxRank && !def.primaryMuscles.some((m) => exclude.has(m));
  /** A favourite (or any candidate) fits a slot of its pattern and muscles whose role suits it (never a heavy lift as power). */
  const fits = (def: ExerciseDefinition, slot: Slot) =>
    slot.patterns.includes(def.pattern) && def.primaryMuscles.some((m) => slot.muscles.includes(m)) && suitsRole(def, slot.role);

  function favoriteFor(slot: Slot, used: Set<Id>): ExerciseDefinition | null {
    // A main slot the gym can load heavily (barbell, trap bar, machine) takes only a favourite that loads as heavily (`favoriteSuitsSlot`).
    const heavyMain = slot.role === "main" && usableFor(slot, difficultyRank(exp)).some(loadsHeavy);
    // A slot where the favourite would be a third near-identical exercise is not one it fits.
    const ok = favorites.filter((d) => fits(d, slot) && usable(d, 2) && !used.has(d.id) && (!heavyMain || loadsHeavy(d)) && dupLevel(used, d) < 2);
    ok.sort(
      (a, b) =>
        (weekUses.get(a.id) ?? 0) - (weekUses.get(b.id) ?? 0) ||
        (lastUsed?.get(a.id) ?? -1) - (lastUsed?.get(b.id) ?? -1) ||
        favorites.indexOf(a) - favorites.indexOf(b),
    );
    return ok[0] ?? null;
  }

  /** Two-sided (per-leg / per-arm) work costs twice the time: compact days prefer bilateral options outside the single-leg slot. */
  const timeCostly = (def: ExerciseDefinition) => (def.tags ?? []).includes("unilateral");

  /** Usable candidates per slot and difficulty cap (fixed for one generation; cached). */
  const usableCache = new Map<Slot, Map<number, ExerciseDefinition[]>>();
  const usableFor = (slot: Slot, maxRank: number) => {
    let bySlot = usableCache.get(slot);
    if (!bySlot) usableCache.set(slot, (bySlot = new Map()));
    let list = bySlot.get(maxRank);
    if (!list) {
      list = candidatesFor(slot).filter((d) => usable(d, maxRank));
      if (compact && slot.key !== LUNGE.key && slot.key !== SL_HINGE.key) {
        const quick = list.filter((d) => !timeCostly(d));
        // Quick options first; two-sided ones stay as a fallback.
        list = [...quick, ...list.filter((d) => timeCostly(d))];
      }
      bySlot.set(maxRank, list);
    }
    return list;
  };
  /** `nearDuplicate`, memoised for the search (pure on two catalogue entries). */
  const dupCache = new Map<string, boolean>();
  const dup = (a: ExerciseDefinition, b: ExerciseDefinition) => {
    const k = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
    let v = dupCache.get(k);
    if (v === undefined) dupCache.set(k, (v = nearDuplicate(a, b)));
    return v;
  };
  /** Done at a barbell or machine station (pairs only with portable work). */
  const bound = (def: ExerciseDefinition) => {
    const st = stationOf(def);
    return st === "barbell" || st === "machine";
  };
  /** The day a `used` set belongs to (so a pick can see the session it joins). */
  const usedOwner = new Map<Set<Id>, DayState>();
  /** How many of the session's strength exercises `def` would duplicate (`nearDuplicate`): 0 is a real addition, 1 a pair, 2+ a third copy. */
  const dupLevel = (used: Set<Id>, def: ExerciseDefinition) => {
    const day = usedOwner.get(used);
    if (!day) return 0;
    let n = 0;
    for (const p of day.picks) if (p.role !== "primer" && p.role !== "power" && dup(p.def, def)) n++;
    return n;
  };
  function choose(slot: Slot, used: Set<Id>): ExerciseDefinition | null {
    // Lifters 60+ get the lightest loaded power option on the list, even one level up in difficulty.
    const ranks = slot.role === "power" && age >= 60 ? [Math.min(2, difficultyRank(exp) + 1), 2] : [difficultyRank(exp), 2];
    for (const maxRank of ranks) {
      // A real variation first, then one that pairs with a near-identical pick; never a third copy
      // (an empty slot beats push-up, decline push-up and diamond push-up in one session).
      // A superset day needs partners it can run side by side: once half its exercises sit at a
      // barbell or machine station, accessory and secondary picks prefer portable or cable work
      // (a dumbbell calf raise pairs with the barbell row; the calf machine does not) — not bands,
      // a lighter tool than the machine they would replace.
      const day = usedOwner.get(used);
      const crowded = !!day && day.style === "mostly" && slot.role !== "main" && 2 * day.picks.filter((p) => bound(p.def)).length >= day.picks.length;
      for (const tier of crowded ? [0, 0.5, 1, 1.5] : [0.5, 1.5]) {
        let first: ExerciseDefinition | null = null;
        for (const d of usableFor(slot, maxRank)) {
          if (used.has(d.id) || dupLevel(used, d) > Math.floor(tier) || (tier % 1 === 0 && (bound(d) || (d.equipment.includes("bands") && !equipment.every((q) => q === "bands" || q === "bodyweight"))))) continue;
          if (slot.role === "main") return d;
          // Variety across the week, but only among the slot's own preferred options and never a
          // step down from a loaded lift to an unloaded one: the incline press again beats a
          // close-grip press nobody asked for, and a dumbbell row again beats a door-frame row.
          if ((weekUses.get(d.id) ?? 0) === 0 && (!first || (slot.prefer.includes(d.id) && (first.tracking !== "weight_reps" || d.tracking === "weight_reps")))) return d;
          first ??= d;
        }
        if (first) return first;
      }
    }
    return null;
  }

  const pickFor = (slot: Slot, used: Set<Id>): { def: ExerciseDefinition; favorite: boolean } | null => {
    const fav = favoriteFor(slot, used);
    if (fav) return { def: fav, favorite: true };
    const def = choose(slot, used);
    return def ? { def, favorite: false } : null;
  };

  // ── sets and rest by role ──
  const highFrequency = preferences.daysPerWeek >= 5 ? 1 : 0;
  const mainSets = Math.min(compact ? 3 : 5, Math.max(3, { beginner: 3, intermediate: 4, advanced: 5 }[exp] + (emphasis === "strength" ? 1 : 0) - highFrequency));
  // A compact session is two or three hard sets of the essentials: nothing but a main lift runs four.
  const roleMax: Record<Role, number> = { primer: 2, power: 3, main: mainSets, secondary: compact ? 3 : 4, accessory: emphasis === "strength" || compact ? 3 : 4, core: 3, carry: 3 };
  /** Minimum effective dose per exercise: two hard sets (main lifts three, two in a compact session or at four or more days a week). */
  const minSets = (p: PickItem) => (p.role === "main" ? (compact || preferences.daysPerWeek >= 4 ? 2 : 3) : p.role === "primer" ? 1 : 2);
  function baseRest(role: Role, def: ExerciseDefinition): number {
    switch (role) {
      case "primer":
        return 20;
      case "main":
        if (brief) return emphasis === "strength" ? 150 : emphasis === "hypertrophy" ? 90 : 120;
        return emphasis === "strength" ? (exp === "advanced" ? 240 : 180) : emphasis === "hypertrophy" ? 120 : 150;
      case "secondary":
        if (!def.compound) return brief ? 60 : 75;
        if (brief) return emphasis === "strength" ? 120 : 75;
        return emphasis === "strength" ? 150 : emphasis === "hypertrophy" ? 90 : 120;
      case "power":
        return brief ? 60 : 90;
      case "carry":
        return brief ? 60 : 90;
      case "core":
        return brief ? 30 : 45;
      default:
        return brief ? 45 : emphasis === "strength" ? 75 : 60;
    }
  }
  /** Short days may lengthen rest up to these (still within normal practice for the role). */
  const restCap: Record<Role, number> = { primer: 30, power: 120, main: emphasis === "strength" ? 240 : 180, secondary: 150, accessory: 90, core: 60, carry: 120 };
  /** Shortest rests the time fit may use. */
  const restFloor: Record<Role, number> = { primer: 20, power: 60, main: compact || emphasis === "hypertrophy" ? 90 : 120, secondary: 60, accessory: compact ? 30 : 45, core: 30, carry: 45 };

  const dayOf = new Map<PickItem, DayState>();
  /** Sessions a week per muscle (`muscleFrequency`), reset whenever an exercise is added or removed. */
  let freqCache: Map<MuscleGroup, number> | null = null;
  const add = (day: DayState, def: ExerciseDefinition, role: Role, slot: Slot | string, sets: number, favorite: boolean, anchor = false): PickItem => {
    const p: PickItem = {
      def,
      role,
      slotKey: typeof slot === "string" ? slot : slot.key,
      slot: typeof slot === "string" ? null : slot,
      focus: def.primaryMuscles.some((m) => focus.includes(m)),
      favorite,
      sets,
      restS: baseRest(role, def),
      order: order++,
      anchor,
    };
    day.picks.push(p);
    day.used.add(def.id);
    dayOf.set(p, day);
    weekUses.set(def.id, (weekUses.get(def.id) ?? 0) + 1);
    freqCache = null;
    return p;
  };
  const remove = (day: DayState, p: PickItem) => {
    day.picks.splice(day.picks.indexOf(p), 1);
    day.used.delete(p.def.id);
    weekUses.set(p.def.id, (weekUses.get(p.def.id) ?? 1) - 1);
    freqCache = null;
  };
  const restore = (day: DayState, p: PickItem) => {
    day.picks.push(p);
    day.used.add(p.def.id);
    dayOf.set(p, day);
    weekUses.set(p.def.id, (weekUses.get(p.def.id) ?? 0) + 1);
    freqCache = null;
  };

  // ── 1–2: anchors (elastic in short sessions) ──
  const days: DayState[] = plan.days.map((tpl) => ({ tpl, picks: [], used: new Set<Id>(), slots: [...tpl.slots], closed: false, style, triSets: false }));
  for (const d of days) usedOwner.set(d.used, d);
  const nDays = days.length;
  const fullBody = plan.days.every((d) => d.label.startsWith("Full"));
  /** Full McGill primer every day from 50 minutes; on alternate days to 50; once or twice a week in compact sessions. */
  const fullPrimerOn = (di: number) => !brief || nDays === 1 || (compact ? di === 0 || (nDays >= 4 && di === 2) : di % 2 === 0);
  const carryDays = new Set<number>();
  if (longevity) {
    const cands = days.map((_, i) => i).filter((i) => fullBody || days[i]!.tpl.lower || i === nDays - 1);
    const chosen = brief ? cands.filter((_, k) => k % 2 === 0) : cands;
    for (const i of chosen) carryDays.add(i);
  } else if (goal === "general_fitness") carryDays.add(nDays - 1);
  const wantsPower = healthGoal || age >= 60;
  let powerDay = days.findIndex((d) => d.tpl.lower);
  if (powerDay < 0) powerDay = 0;
  if (brief && wantsPower && carryDays.has(powerDay) && nDays > 1) {
    const alt = days.findIndex((d, i) => d.tpl.lower && !carryDays.has(i));
    const any = days.findIndex((_, i) => !carryDays.has(i));
    powerDay = alt >= 0 ? alt : any >= 0 ? any : powerDay;
  }
  // One round of the Big 3 in sessions up to ~45 minutes, two rounds in longer ones.
  const primerSets = brief ? 1 : 2;
  days.forEach((day, di) => {
    if (longevity) {
      const ok = MCGILL_IDS.map((mid) => getExercise(mid)!).filter((d) => !avoid.has(d.id) && !d.primaryMuscles.some((m) => exclude.has(m)));
      if (fullPrimerOn(di)) for (const d of ok) add(day, d, "primer", "primer", primerSets, favorites.includes(d));
      else {
        // One primer movement, rotating through the Big 3 across the week.
        const d = ok[di % Math.max(1, ok.length)];
        if (d) add(day, d, "primer", "primer", 1, favorites.includes(d));
      }
    }
    const anchors = compact ? day.tpl.anchors.slice(0, 2).map((a, k) => (k === 0 ? a : { ...a, role: a.role === "main" ? ("secondary" as Role) : a.role })) : day.tpl.anchors;
    // A compact day's remaining anchors head the fill pool.
    if (compact) day.slots = [...day.tpl.anchors.slice(2).map((a) => (a.role === "main" ? { ...a, role: "secondary" as Role } : a)), ...day.slots];
    // One single-leg slot a week in a compact plan (per-side work costs double the time); the requirement check adds it back if needed.
    if (compact && di > 0) day.slots = day.slots.filter((sl) => sl.key !== LUNGE.key);
    for (const slot of anchors) {
      if (slot.muscles.every((m) => exclude.has(m))) continue;
      let c = pickFor(slot, day.used);
      // No bar, cable or band: the day's vertical pull becomes another row (a dumbbell row again
      // beats a session with no pull at all).
      if (!c && slot.prefer[0] === P.pullVert[0]) {
        const row = pickFor({ ...PULL_H2, key: slot.key, role: slot.role }, day.used);
        // Only a loaded row: with bodyweight alone the week's other rows already cover it.
        if (row && row.def.tracking === "weight_reps") c = row;
      }
      if (!c) continue;
      if (slot.role === "main") add(day, c.def, "main", slot, mainSets, c.favorite, true);
      else add(day, c.def, slot.role, slot, compact ? 2 : 3, c.favorite, true);
    }
    if (carryDays.has(di)) {
      const c = pickFor(CARRY, day.used);
      if (c) add(day, c.def, "carry", CARRY, 2, c.favorite);
    }
    day.slots = day.slots.filter((sl) => sl.role !== "carry");
  });
  // One power movement a week for health goals and lifters 60+.
  if (wantsPower) {
    const day = days[powerDay]!;
    // On an upper-body day (a 2-day upper/lower week whose lower day carries the carry) the power work is a throw or a push press, not a jump.
    const c = pickFor(day.tpl.lower ? (age >= 60 ? POWER_OLDER : POWER) : POWER_UPPER, day.used);
    if (c) add(day, c.def, "power", "power", 2, c.favorite);
  }

  // ── volume bookkeeping ──
  /** Strength exercises in a day: everything but the primer and the power movement. */
  const workCountOf = (day: DayState) => day.picks.filter((p) => p.role !== "primer" && p.role !== "power").length;
  const capOf = (day: DayState) => exerciseCapFor(minutes, day.style, preferences.daysPerWeek, emphasis);
  const credit = () => {
    const week = zeroMuscles();
    const perDay = days.map((d) => {
      const m = zeroMuscles();
      for (const p of d.picks) if (p.role !== "primer" && p.role !== "power") creditSets(m, p.def, p.sets);
      return m;
    });
    for (const d of perDay) for (const k of ALL_MUSCLE_GROUPS) week[k] += d[k];
    return { week, perDay };
  };
  const exercisesFor = (day: DayState): ProgramExercise[] => {
    const ordered = [...day.picks].sort((a, b) => roleRank(a.role) - roleRank(b.role) || (a.role === "primer" ? MCGILL_IDS.indexOf(a.def.id as never) - MCGILL_IDS.indexOf(b.def.id as never) : largestMuscleRank(a.def) - largestMuscleRank(b.def)));
    const list = ordered.map((p) => prescribe(p));
    alternate(day, list);
    return applySupersetStyle(list, day.style, { emphasis, allowCompoundTriSets: day.triSets, growPartners: false });
  };
  /**
   * A lift trained on two or more days alternates a heavier day (lower half of the range) and a
   * volume day (upper half) for intermediate and advanced lifters (§3.3).
   */
  const alternate = (day: DayState, list: ProgramExercise[]) => {
    if (exp === "beginner") return;
    const di = days.indexOf(day);
    for (const pe of list) {
      if (pe.role !== "main" && pe.role !== "secondary") continue;
      const def = getExercise(pe.exerciseId)!;
      if (def.tracking !== "weight_reps" || !def.compound) continue;
      const has = (d: DayState) => d.picks.some((p) => p.def.id === pe.exerciseId && (p.role === "main" || p.role === "secondary"));
      if (days.filter(has).length < 2) continue;
      const k = days.slice(0, di).filter(has).length;
      const w = pe.repMax - pe.repMin;
      if (w < 2) continue;
      if (k % 2 === 0) {
        pe.repMax = pe.repMin + Math.ceil(w / 2);
        pe.notes = [pe.notes, "Heavier day: the lower end of the range"].filter(Boolean).join(". ");
      } else {
        pe.repMin = pe.repMin + Math.floor(w / 2);
        pe.notes = [pe.notes, "Volume day: the upper end of the range"].filter(Boolean).join(". ");
      }
    }
  };
  const minuteCache = new Map<string, number>();
  // Memoised: the fill, fit and search loops ask for the same day many times.
  const minutesOf = (day: DayState) => {
    const key = `${days.indexOf(day)}|${day.style}|${day.triSets ? 1 : 0}|${day.picks.map((p) => `${p.def.id}:${p.sets}:${p.restS}:${p.role}`).join(",")}|${days.map((d) => d.picks.map((p) => p.def.id).join(".")).join("/")}`;
    let m = minuteCache.get(key);
    if (m === undefined) {
      m = estimateSessionMinutes(exercisesFor(day), { age });
      minuteCache.set(key, m);
    }
    return m;
  };

  const canHoldWeight = equipment.includes("dumbbell") || equipment.includes("kettlebell");
  function prescribe(p: PickItem): ProgramExercise {
    const def = p.def;
    // A bodyweight leg or calf movement in a gym with dumbbells takes the lifter's own range, like
    // any loaded lift: at the top of it, hold a dumbbell (not twenty single-leg calf raises).
    const holdsLoad = def.tracking === "bodyweight_reps" && def.incrementKg > 0 && canHoldWeight && (["squat", "lunge", "hinge"].includes(def.pattern) || (def.pattern === "isolation" && (def.primaryMuscles[0] === "calves" || def.primaryMuscles[0] === "glutes")));
    let { repMin, repMax } = repRangeFor(holdsLoad ? { ...def, tracking: "weight_reps" } : def, { repRange, role: p.role, age });
    // A dumbbell or kettlebell squat or hinge is limited by holding the weight, not by the legs: no
    // goblet squat for 4–6. Strength ranges start at 6 for it (6–8).
    if (def.tracking === "weight_reps" && (def.pattern === "squat" || def.pattern === "hinge") && loadingStyle(def) === "free_weight" && repMin < 6) {
      repMin = 6;
      repMax = Math.max(repMax, 8);
    }
    if (p.role === "primer") {
      repMin = def.id === "mcgill_curlup" ? 6 : def.id === "bird_dog" ? 8 : 20;
      repMax = repMin;
    }
    const pe: ProgramExercise = {
      exerciseId: def.id,
      sets: p.sets,
      repMin,
      repMax,
      restS: p.restS,
      role: p.role,
      progression: progressionModeFor(def, p.role, exp, emphasis),
    };
    if (p.role === "primer") pe.notes = "McGill Big 3 — spine-sparing core primer";
    else if (p.role === "power") pe.notes = age >= 60 ? "Power: light and fast — stop each set before it slows down" : "Power: explosive reps, stop well short of fatigue";
    else if (p.focus) pe.notes = "Focus muscle — extra volume";
    if (p.favorite) pe.rationale = FAVORITE_RATIONALE;
    return pe;
  }

  const target = (m: MuscleGroup) => targets[m].target;
  const max = (m: MuscleGroup) => targets[m].max;
  const limit = minutes * 1.1;
  const budgetHi = minutes * 1.08;

  /** Days that still have a slot training muscle m. */
  const daysLeftFor = (m: MuscleGroup) => days.filter((d) => !d.closed && d.slots.some((sl) => sl.muscles.includes(m))).length;

  /**
   * How much a muscle's deficit matters when filling: the large movers first; small muscles that
   * already get indirect work, and core (heavily trained by every compound), count less.
   */
  const WEIGHT: Record<MuscleGroup, number> = { chest: 1, back: 1, shoulders: 0.8, quads: 1, hamstrings: 1, glutes: 0.8, biceps: 0.6, triceps: 0.6, calves: 0.5, core: 0.5, forearms: 0.3, traps: 0.3 };

  function scoreCandidate(def: ExerciseDefinition, sets: number, weekC: Record<MuscleGroup, number>, dayC: Record<MuscleGroup, number>, favorite: boolean): number {
    const c = zeroMuscles();
    creditSets(c, def, sets);
    let sc = 0;
    for (const m of ALL_MUSCLE_GROUPS) {
      if (c[m] === 0) continue;
      if (targets[m].excluded) return -Infinity;
      if (dayC[m] + c[m] > SESSION_SET_SOFT_CAP) return -Infinity;
      const deficit = Math.max(0, target(m) - weekC[m]);
      sc += WEIGHT[m] * Math.min(c[m], deficit);
      const over = Math.min(c[m], weekC[m] + c[m] - max(m));
      if (over > 0) sc -= over * (def.primaryMuscles.includes(m) ? 2 : 0.6);
    }
    if (favorite && (weekUses.get(def.id) ?? 0) === 0) sc += 100;
    return sc;
  }

  function setsFromDeficit(def: ExerciseDefinition, role: Role, weekC: Record<MuscleGroup, number>, dayC: Record<MuscleGroup, number>): number {
    let need = 0;
    for (const m of def.primaryMuscles) need = Math.max(need, (target(m) - weekC[m]) / Math.max(1, daysLeftFor(m)));
    let sets = Math.max(2, Math.min(compact ? 3 : roleMax[role], Math.round(need)));
    while (sets > 2 && def.primaryMuscles.some((m) => weekC[m] + sets > max(m) + 1 || dayC[m] + sets > SESSION_SET_SOFT_CAP)) sets--;
    return sets;
  }

  // ── 3: fill by deficit, round-robin ──
  const fillSkip = new Set<Slot>();
  for (let guard = 0; guard < 40; guard++) {
    let added = false;
    for (const day of days) {
      if (day.closed) continue;
      // A full session takes no more exercises: the search gives the existing ones more sets instead.
      if (workCountOf(day) >= capOf(day)) {
        day.closed = true;
        continue;
      }
      const { week: weekC, perDay } = credit();
      const dayC = perDay[days.indexOf(day)]!;
      let best: { slot: Slot; def: ExerciseDefinition; favorite: boolean; score: number; sets: number } | null = null;
      for (const slot of day.slots) {
        if (fillSkip.has(slot) || slot.muscles.every((m) => exclude.has(m))) continue;
        const c = pickFor(slot, day.used);
        if (!c) continue;
        const sets = setsFromDeficit(c.def, slot.role, weekC, dayC);
        const sc = scoreCandidate(c.def, sets, weekC, dayC, c.favorite) + (slot.role === "secondary" ? 0.25 : 0);
        if (sc > 0.75 && (!best || sc > best.score)) best = { slot, def: c.def, favorite: c.favorite, score: sc, sets };
      }
      if (!best) {
        day.closed = true;
        continue;
      }
      day.slots.splice(day.slots.indexOf(best.slot), 1);
      const p = add(day, best.def, best.slot.role, best.slot, best.sets, best.favorite);
      while (minutesOf(day) > budgetHi && p.sets > 2) p.sets--;
      if (minutesOf(day) > budgetHi) {
        remove(day, p);
        // The slot stays in the pool for the rebalancing search; the fill moves on.
        day.slots.push(best.slot);
        fillSkip.add(best.slot);
        // Smaller slots keep trying; the day closes when nothing small is left.
        if (!day.slots.some((sl) => !fillSkip.has(sl) && (sl.role === "core" || sl.role === "accessory"))) day.closed = true;
        continue;
      }
      added = true;
    }
    if (!added) break;
  }

  // ── 4: requirements and balance ──
  const allPicks = () => days.flatMap((d) => d.picks);
  const assemble = (): Program => buildProgram(days.map((d) => exercisesFor(d)));
  const auditCtx = { goal, experience: exp, emphasis, focusMuscles: focus, excludeMuscles: [...exclude], equipment, age };
  /** Muscles the equipment can train directly (some usable exercise has them as a primary muscle). */
  const trainable = new Set(ALL_MUSCLE_GROUPS.filter((m) => !exclude.has(m) && EXERCISES.some((d) => d.primaryMuscles.includes(m) && d.pattern !== "power" && !(d.tags ?? []).includes("mcgill") && usable(d, 2))));
  /** Trainable muscles under the 4-set floor; past the compact length they count as errors for the generator (the audit only notes small ones). */
  const floorShort = (): MuscleGroup[] => {
    if (compact) return [];
    const { week } = credit();
    return ALL_MUSCLE_GROUPS.filter((m) => trainable.has(m) && week[m] < MIN_EFFECTIVE_SETS - 1e-9);
  };
  /**
   * Side delts (hypertrophy emphasis, intermediate and advanced, past the compact length): pressing credits "shoulders", but
   * it trains the front delt; the side delt needs a raise. Without this rule a hypertrophy plan
   * sat "in band" on shoulders from pressing half-credits with no lateral raise at all.
   */
  // A front raise trains the front delt (pressing already does) and a push-up plus the serratus: neither is a side-delt raise.
  const isSideDelt = (def: ExerciseDefinition) => def.pattern === "isolation" && def.primaryMuscles.includes("shoulders") && !countsAsPull(def) && def.id !== "front_raise" && def.id !== "push_up_plus";
  const sideDeltOk = emphasis !== "hypertrophy" || exp === "beginner" || compact || exclude.has("shoulders") || !EXERCISES.some((d) => isSideDelt(d) && usable(d, 2));
  const sideDeltShort = (): boolean => !sideDeltOk && !days.some((d) => d.picks.some((p) => isSideDelt(p.def)));
  /**
   * Single-leg work is an audit error only for longevity and general fitness, but every plan with
   * legs to train keeps it once the requirement pass has added it (the search may not fold the
   * only split squat into the back squat).
   */
  const singleLegAvailable = EXERCISES.some((d) => isUnilateralLower(d) && usable(d, 2));
  const singleLegShort = (): boolean => lowerOk && singleLegAvailable && !days.some((d) => d.picks.some((p) => isUnilateralLower(p.def)));
  const errorCount = () => auditProgram(assemble(), { ...auditCtx, skipTime: true }).errors.length + floorShort().length + Number(sideDeltShort()) + Number(singleLegShort());
  const tryChange = (apply: () => void, undo: () => void): boolean => {
    const before = errorCount();
    apply();
    const e = errorCount();
    if (e > before) {
      undo();
      return false;
    }
    return true;
  };
  /** Shortest days first, preferring days that match. */
  const byRoom = (pred: (d: DayState) => boolean = () => true) => [...days].sort((a, b) => Number(pred(b)) - Number(pred(a)) || minutesOf(a) - minutesOf(b));
  const ensure = (has: () => boolean, slots: Slot[], dayPref: (d: DayState) => boolean, okDef: (d: ExerciseDefinition) => boolean = () => true) => {
    if (has()) return;
    for (const day of byRoom(dayPref)) {
      for (const slot of slots) {
        const c = pickFor(slot, day.used);
        if (c && okDef(c.def)) {
          add(day, c.def, slot.role, slot, 2, c.favorite);
          return;
        }
      }
    }
  };
  const lowerOk = !["quads", "glutes", "hamstrings"].every((m) => exclude.has(m as MuscleGroup));
  const backOk = !exclude.has("back");
  const pushOk = !(exclude.has("chest") && exclude.has("shoulders"));
  const ensureRequirements = () => {
    if (healthGoal) {
      ensure(() => allPicks().some((p) => isBracingCore(p.def)), [CORE, CORE_B], (d) => d.tpl.lower, isBracingCore);
      ensure(() => allPicks().some((p) => p.def.pattern === "carry"), [CARRY], (d) => d.tpl.lower);
      ensure(() => allPicks().some((p) => p.role === "power" || isPower(p.def)), [age >= 60 ? POWER_OLDER : POWER], (d) => d.tpl.lower);
    }
    if (lowerOk) ensure(() => allPicks().some((p) => isUnilateralLower(p.def)), [LUNGE, SL_HINGE], (d) => d.tpl.lower, isUnilateralLower);
    if (!sideDeltOk) ensure(() => !sideDeltShort(), [DELT], (d) => !d.tpl.lower || d.tpl.label.startsWith("Full"), isSideDelt);
  };
  ensureRequirements();

  const patternSets = () => {
    const out = { push: 0, pull: 0, hinge: 0, knee: 0 };
    for (const d of days) {
      for (const p of d.picks) {
        if (p.role === "primer" || p.role === "power") continue;
        if (p.def.pattern === "push") out.push += p.sets;
        else if (countsAsPull(p.def)) out.pull += p.sets;
        else if (p.def.pattern === "hinge") out.hinge += p.sets;
        else if (p.def.pattern === "squat" || p.def.pattern === "lunge") out.knee += p.sets;
      }
    }
    return out;
  };
  const adjustable = (pattern: MovementPattern | MovementPattern[], up: boolean) => {
    const pats = Array.isArray(pattern) ? pattern : [pattern];
    return allPicks()
      .filter((p) => pats.includes(p.def.pattern) && p.role !== "primer" && p.role !== "power")
      .filter((p) => (up ? p.sets < roleMax[p.role] : p.sets > minSets(p)))
      .sort((a, b) => (up ? a.sets - b.sets : b.sets - a.sets) || roleRank(b.role) - roleRank(a.role));
  };
  /** Push ≤ pull and hinge within 30% of squat + lunge: rear-delt pulling and trimmed pressing before more rows. */
  const repairBalance = () => {
    for (let g = 0; g < 16 && backOk && pushOk; g++) {
      const ps = patternSets();
      if (ps.pull >= ps.push) break;
      const { week } = credit();
      const down = adjustable("push", false).find((p) => p.role !== "main" && p.def.primaryMuscles.every((m) => week[m] - 1 >= targets[m].min));
      const rear = adjustable("pull", true).find((p) => !p.def.primaryMuscles.includes("back"));
      const up = adjustable("pull", true).find((p) => p.def.primaryMuscles.every((m) => week[m] + 1 <= max(m)));
      if (down) down.sets--;
      else if (rear) rear.sets++;
      else if (up) up.sets++;
      else {
        const day = byRoom()[0]!;
        const rp = pickFor(REAR_PULL, day.used);
        const rearPull = rp && countsAsPull(rp.def) ? rp : null;
        const c = rearPull ?? pickFor(PULL_H2, day.used);
        if (!c) break;
        add(day, c.def, rearPull ? "accessory" : "secondary", rearPull ? REAR_PULL : PULL_H2, 2, c.favorite);
      }
    }
    for (let g = 0; g < 16 && lowerOk; g++) {
      const ps = patternSets();
      const hi = Math.max(ps.hinge, ps.knee);
      if (hi === 0 || Math.abs(ps.hinge - ps.knee) / hi <= 0.3) break;
      const hingeLow = ps.hinge < ps.knee;
      const up = adjustable(hingeLow ? "hinge" : ["squat", "lunge"], true)[0];
      const down = adjustable(hingeLow ? ["squat", "lunge"] : "hinge", false).find((p) => p.role !== "main");
      if (up && (!down || g % 2 === 0)) up.sets++;
      else if (down) down.sets--;
      else {
        const pat = hingeLow ? "hinge" : "lunge";
        const has = (d: DayState) => Number(d.picks.some((p) => p.def.pattern === pat));
        const day = [...days].filter((d) => d.tpl.lower).sort((x, y) => has(x) - has(y) || minutesOf(x) - minutesOf(y))[0] ?? days[0]!;
        const c = pickFor(hingeLow ? HINGE_SEC : LUNGE, day.used);
        if (!c) break;
        add(day, c.def, "secondary", "balance_fix", 2, c.favorite);
      }
    }
  };
  /** Major muscles at or above the minimum effective dose. */
  const repairFloor = () => {
    for (let g = 0; g < 20; g++) {
      const { week } = credit();
      const low = [...MAJOR_MUSCLES].find((m) => !exclude.has(m) && week[m] < MIN_EFFECTIVE_SETS);
      if (!low) break;
      const up = allPicks()
        .filter((p) => p.def.primaryMuscles.includes(low) && p.role !== "primer" && p.role !== "power" && p.sets < roleMax[p.role])
        .sort((a, b) => a.sets - b.sets)[0];
      if (up) {
        up.sets++;
        continue;
      }
      const slot = [CORE, HAM, QUAD, GLUTE, DELT, REAR, PULL_H2, PUSH_H2].find((sl) => sl.muscles.includes(low));
      const day = byRoom()[0]!;
      const c = slot ? pickFor(slot, day.used) : null;
      if (!c || !slot) break;
      add(day, c.def, slot.role, `${slot.key}_floor`, 2, c.favorite);
    }
  };
  repairBalance();
  repairFloor();

  // ── time fit (hard: every day at most +10%) ──
  const importance = (p: PickItem) => Math.max(...p.def.primaryMuscles.map((m) => WEIGHT[m])) + (p.role === "main" ? 2 : p.role === "secondary" ? 0.5 : 0);
  const otherDays = (day: DayState) => days.filter((d) => d !== day);
  const fitSteps: Array<(day: DayState) => boolean> = [
    // Supersets where the lifter allows them: "some" becomes "mostly" on a day that does not fit.
    (day) => {
      if (style !== "some" || day.style === "mostly") return false;
      const before = minutesOf(day);
      day.style = "mostly";
      if (minutesOf(day) < before) return true;
      day.style = style;
      return false;
    },
    // Trim accessory, core and secondary sets toward two while the muscle stays in its band.
    (day) => {
      const { week } = credit();
      const cands = day.picks
        .filter((p) => (p.role === "accessory" || p.role === "core" || p.role === "secondary") && p.sets > 2)
        .filter((p) => p.def.primaryMuscles.every((m) => week[m] - 1 >= targets[m].min))
        .sort((a, b) => importance(a) - importance(b) || b.sets - a.sets);
      return cands.some((p) => tryChange(() => p.sets--, () => p.sets++));
    },
    // Drop the lowest-priority accessory or core move (small muscles first).
    (day) => {
      const cands = day.picks.filter((p) => p.role === "accessory" || p.role === "core").sort((a, b) => Number(a.favorite) - Number(b.favorite) || importance(a) - importance(b) || b.order - a.order);
      return cands.some((p) => tryChange(() => remove(day, p), () => restore(day, p)));
    },
    // Shorter accessory and core rests.
    (day) => {
      const cands = day.picks.filter((p) => (p.role === "accessory" || p.role === "core") && p.restS > restFloor[p.role]);
      for (const p of cands) p.restS = Math.max(restFloor[p.role], p.restS - 15);
      return cands.length > 0;
    },
    // Shorter secondary rests.
    (day) => {
      const cands = day.picks.filter((p) => p.role === "secondary" && p.restS > restFloor.secondary);
      for (const p of cands) p.restS = Math.max(restFloor.secondary, p.restS - 15);
      return cands.length > 0;
    },
    // Compound tri-sets when the lifter pairs exercises anyway.
    (day) => {
      if (day.style !== "mostly" || day.triSets) return false;
      const before = minutesOf(day);
      day.triSets = true;
      if (minutesOf(day) < before) return true;
      day.triSets = false;
      return false;
    },
    // Any sets down to the minimum effective dose (least important first).
    (day) => {
      const cands = day.picks.filter((p) => p.role !== "primer" && p.role !== "power" && p.sets > minSets(p)).sort((a, b) => importance(a) - importance(b) || b.sets - a.sets);
      return cands.some((p) => tryChange(() => p.sets--, () => p.sets++));
    },
    // Shorter main-lift rests.
    (day) => {
      const cands = day.picks.filter((p) => p.role === "main" && p.restS > restFloor.main);
      for (const p of cands) p.restS = Math.max(restFloor.main, p.restS - 30);
      return cands.length > 0;
    },
    // Abbreviate the primer to one movement when the full primer runs on another day.
    (day) => {
      const primers = day.picks.filter((p) => p.role === "primer");
      if (primers.length < 2) return false;
      const fullElsewhere = otherDays(day).some((d) => d.picks.filter((p) => p.role === "primer").length >= 2);
      if (!fullElsewhere) return false;
      const drop = primers.slice(1);
      return tryChange(() => drop.forEach((p) => remove(day, p)), () => drop.forEach((p) => restore(day, p)));
    },
    // Move the carry or the power movement to a day with room, or drop it when another day has one.
    (day) => {
      for (const p of day.picks.filter((x) => x.role === "carry" || x.role === "power")) {
        const elsewhere = otherDays(day).some((d) => d.picks.some((x) => x.role === p.role));
        if (elsewhere && tryChange(() => remove(day, p), () => restore(day, p))) return true;
        for (const d2 of byRoom((d) => d !== day && !d.used.has(p.def.id))) {
          if (d2 === day || d2.used.has(p.def.id)) continue;
          const moved = { ...p, order: order++ };
          restore(d2, moved);
          const fitsThere = minutesOf(d2) <= budgetHi;
          remove(d2, moved);
          if (!fitsThere) continue;
          if (tryChange(() => (remove(day, p), restore(d2, moved)), () => (remove(d2, moved), restore(day, p)))) return true;
        }
      }
      return false;
    },
    // Drop a secondary compound (never a main lift) when the week stays covered.
    (day) => {
      const cands = day.picks.filter((p) => p.role === "secondary").sort((a, b) => importance(a) - importance(b) || b.order - a.order);
      return cands.some((p) => tryChange(() => remove(day, p), () => restore(day, p)));
    },
    // A second main lift becomes a two-set secondary lift.
    (day) => {
      const mains = day.picks.filter((p) => p.role === "main");
      if (mains.length < 2) return false;
      const p = mains[mains.length - 1]!;
      const was = { role: p.role, sets: p.sets, restS: p.restS };
      return tryChange(
        () => Object.assign(p, { role: "secondary", sets: 2, restS: baseRest("secondary", p.def) }),
        () => Object.assign(p, was),
      );
    },
    // Main lifts to two sets, then a primer movement when another day keeps the primer.
    (day) => {
      const m = day.picks.find((p) => p.role === "main" && p.sets > 2);
      if (m && tryChange(() => m.sets--, () => m.sets++)) return true;
      const pr = day.picks.filter((p) => p.role === "primer");
      if (pr.length > 1 || (pr.length > 0 && otherDays(day).some((d) => d.picks.some((p) => p.role === "primer")))) {
        const p = pr[pr.length - 1]!;
        return tryChange(() => remove(day, p), () => restore(day, p));
      }
      return false;
    },
  ];
  const fitTime = () => {
    for (const day of days) {
      for (let guard = 0; guard < 80 && minutesOf(day) > limit; guard++) {
        if (!fitSteps.some((step) => step(day))) break;
      }
    }
  };

  // ── 5: rebalance the week against the bands, inside each day's time ──
  /** Cost of a muscle's weekly sets against its band: out of band is expensive, distance from target cheap. */
  const COST_W: Record<MuscleGroup, number> = { chest: 1, back: 1, quads: 1, hamstrings: 1, shoulders: 0.9, glutes: 0.8, core: 0.5, biceps: 0.6, triceps: 0.6, calves: 0.5, forearms: 0.3, traps: 0.3 };
  type Patterns = ReturnType<typeof patternSets>;
  /** Each exercise costs a little: fewer exercises with more sets beats many two-set fragments. */
  const EXERCISE_COST = 0.6;
  const MI = new Map(ALL_MUSCLE_GROUPS.map((m, i) => [m, i]));
  const NM = ALL_MUSCLE_GROUPS.length;
  /** Per-muscle cost parameters, by muscle index (hot path). */
  const MP = ALL_MUSCLE_GROUPS.map((m) => ({
    excluded: targets[m].excluded,
    min: targets[m].min,
    max: targets[m].max,
    target: targets[m].target,
    w: COST_W[m],
    above: INDIRECT_MUSCLES.has(m) ? 0.05 : 0.2,
    // Under the 4-set floor: an error for major muscles; for the rest it matters past the compact length (30-minute plans spend the time on the big movers).
    floor: MAJOR_MUSCLES.has(m) ? 30 : compact ? COST_W[m] : 4,
  }));
  /** Continuous: inside the band, distance from the target; outside, that plus a steep slope (steeper still under the 4-set floor or 15% over the top). */
  const muscleCostAt = (i: number, x: number) => {
    const t = MP[i]!;
    if (t.excluded) return 0;
    const w = t.w;
    if (x < t.min - 1e-9) return 0.5 * w * (t.target - t.min) + 3 * w * (t.min - x) + (x < MIN_EFFECTIVE_SETS ? t.floor * (MIN_EFFECTIVE_SETS - x) : 0);
    if (x > t.max + 1e-9) return t.above * w * (t.max - t.target) + 3 * w * (x - t.max) + (x > t.max * 1.15 ? 10 * w * (x - t.max * 1.15) : 0);
    return (x < t.target ? 0.5 : t.above) * w * Math.abs(x - t.target);
  };
  const capCostAt = (i: number, x: number) => (!MP[i]!.excluded && x > SESSION_SET_SOFT_CAP ? 1.5 * (x - SESSION_SET_SOFT_CAP) : 0);
  const muscleCost = (m: MuscleGroup, x: number) => muscleCostAt(MI.get(m)!, x);
  const capCost = (m: MuscleGroup, x: number) => capCostAt(MI.get(m)!, x);
  // Balance rules carry a flat cost on top, so the search never trades a rule for a little volume.
  const balanceCostOf = (push: number, pull: number, hinge: number, knee: number) => {
    let c = 0;
    if (backOk && pushOk && pull < push) c += 2 + 5 * (push - pull) + (pull < push * 0.8 ? 30 : 0);
    if (lowerOk) {
      const hi = Math.max(hinge, knee);
      const excess = Math.abs(hinge - knee) - 0.28 * hi;
      // Past the audit's error line (60% apart) the plan is wrong, not just imperfect.
      if (excess > 0) c += 1 + 2 * excess + (Math.abs(hinge - knee) > 0.6 * hi ? 30 : 0);
    }
    return c;
  };
  const balanceCost = (ps: Patterns) => balanceCostOf(ps.push, ps.pull, ps.hinge, ps.knee);
  /** Balance-rule pattern: 1 push, 2 pull (incl. scapular isolation), 3 hinge, 4 squat/lunge, 0 other. */
  const patternCode = (def: ExerciseDefinition) => (def.pattern === "push" ? 1 : countsAsPull(def) ? 2 : def.pattern === "hinge" ? 3 : def.pattern === "squat" || def.pattern === "lunge" ? 4 : 0);
  const volumeCost = (week: Record<MuscleGroup, number>, perDay: Array<Record<MuscleGroup, number>>, ps: Patterns, count: number) => {
    let c = EXERCISE_COST * count + balanceCost(ps);
    for (const m of ALL_MUSCLE_GROUPS) {
      c += muscleCost(m, week[m]);
      for (const d of perDay) c += capCost(m, d[m]);
    }
    return c;
  };
  const workCount = () => allPicks().filter((p) => p.role !== "primer").length;
  /**
   * The shape of one session, as a coach reads it: past the exercise cap (`exerciseCapFor`) each
   * extra movement is expensive; past the compact length each two-set fragment costs a little and
   * fragments past a third of the strength work (`twoSetAllowance`) cost more; near-identical
   * exercises (`nearDuplicate`) cost a little as a pair and are prohibitive as three.
   */
  type ShapeItem = { def: ExerciseDefinition; sets: number; role: Role };
  const OVER_CAP_COST = 4;
  const FRAGMENT_COST = 0.3;
  const EXCESS_FRAGMENT_COST = 1.2;
  const DUP_COST = 2;
  const MAIN_SET_COST = 0.8;
  const DAY_BALANCE_COST = 0.5;
  /** The most the shape cost can fall from moving one or two sets (fragments, main sets, day balance), and from adding, removing or swapping one exercise (cap, fragment, a broken triple). */
  const SET_MOVE_SHAPE_BOUND = 2 * (FRAGMENT_COST + EXCESS_FRAGMENT_COST + MAIN_SET_COST + DAY_BALANCE_COST);
  const EXERCISE_MOVE_SHAPE_BOUND = OVER_CAP_COST + FRAGMENT_COST + EXCESS_FRAGMENT_COST + 2 * DUP_COST + 30 + 2 * MAIN_SET_COST + 4 * DAY_BALANCE_COST;
  const shapeCost = (items: readonly ShapeItem[], cap: number, mixed: boolean) => {
    const work = items.filter((i) => i.role !== "primer" && i.role !== "power");
    let c = work.length > cap ? OVER_CAP_COST * (work.length - cap) : 0;
    // The main lifts keep their prescribed sets unless something matters more: an accessory set is
    // cheaper to give up than a squat set.
    // At four or more days a lift trained twice a week flexes by design; one trained once (the trap-bar deadlift of a 4-day upper/lower week) keeps its sets.
    for (const i of work) if (i.role === "main" && i.sets < mainSets && (preferences.daysPerWeek <= 3 || mainDays(i.def.id) <= 1)) c += MAIN_SET_COST * (mainSets - i.sets);
    if (!compact) {
      const strength = work.filter((i) => i.role === "main" || i.role === "secondary" || i.role === "accessory");
      const freq = muscleFrequency();
      const frags = strength.filter((i) => isFragment(i.sets, freq.get(i.def.primaryMuscles[0]!) ?? 1)).length;
      // Four or more days a week spread every muscle thin, so only a session mostly made of fragments costs.
      c += preferences.daysPerWeek >= 4 ? EXCESS_FRAGMENT_COST * Math.max(0, frags - Math.ceil(strength.length / 2)) : FRAGMENT_COST * frags + EXCESS_FRAGMENT_COST * Math.max(0, frags - twoSetAllowance(strength.length));
    }
    c += dupCostOf(work);
    // A full-body or upper session that presses far more than it pulls (three presses, one row) reads wrong even when the week balances.
    if (mixed) {
      let push = 0;
      let pull = 0;
      for (const i of work) {
        if (i.def.pattern === "push") push += i.sets;
        else if (countsAsPull(i.def)) pull += i.sets;
      }
      c += DAY_BALANCE_COST * Math.max(0, push - pull - 2);
    }
    return c;
  };
  /** Near-duplicate cost of a session's strength exercises (memoised by the exercises it holds). */
  const dupCosts = new Map<string, number>();
  const dupCostOf = (work: readonly ShapeItem[]) => {
    const key = work.map((i) => i.def.id).join(",");
    let c = dupCosts.get(key);
    if (c === undefined) {
      c = 0;
      for (const g of redundantGroups(work.map((i) => i.def), dup)) {
        // A focus muscle may take a second variation (a cable curl after the dumbbell curl); never a third.
        if (g.length === 2 && focus.includes(g[0]!.primaryMuscles[0]!)) continue;
        c += DUP_COST * (g.length - 1) + (g.length >= 3 ? 30 * (g.length - 2) : 0);
      }
      dupCosts.set(key, c);
    }
    return c;
  };
  const itemsOf = (day: DayState): ShapeItem[] => day.picks.map((p) => ({ def: p.def, sets: p.sets, role: p.role }));
  /** Days an exercise is a main lift this week. */
  const mainDays = (id: Id) => days.filter((d) => d.picks.some((p) => p.role === "main" && p.def.id === id)).length;
  /** Sessions a week that train each muscle as a primary muscle (strength work only). */
  const muscleFrequency = () => {
    if (freqCache) return freqCache;
    const f = new Map<MuscleGroup, number>();
    for (const d of days) {
      const seen = new Set<MuscleGroup>();
      for (const p of d.picks) if (p.role !== "primer" && p.role !== "power") for (const m of p.def.primaryMuscles) seen.add(m);
      for (const m of seen) f.set(m, (f.get(m) ?? 0) + 1);
    }
    return (freqCache = f);
  };

  /** Full-body and upper days press and pull in the same session. */
  const mixedDay = (day: DayState) => day.tpl.label.startsWith("Full") || day.tpl.label.startsWith("Upper");
  const dayShape = (day: DayState) => shapeCost(itemsOf(day), capOf(day), mixedDay(day));
  const structCost = () => {
    const { week, perDay } = credit();
    return volumeCost(week, perDay, patternSets(), workCount()) + days.reduce((a, d) => a + dayShape(d), 0);
  };
  const timeCost = (t: number) => (t > limit ? 100 * (t - limit) : t < minutes * 0.9 ? 0.25 * (minutes * 0.9 - t) : 0.02 * Math.abs(t - minutes));
  const unitLists = new Map<Id, Array<[number, number]>>();
  /** Non-zero hard-set credit of one set, as [muscle index, credit] (cached per exercise). */
  const unitList = (def: ExerciseDefinition) => {
    let l = unitLists.get(def.id);
    if (!l) {
      const u = zeroMuscles();
      creditSets(u, def, 1);
      l = ALL_MUSCLE_GROUPS.filter((m) => u[m] !== 0).map((m) => [MI.get(m)!, u[m]] as [number, number]);
      unitLists.set(def.id, l);
    }
    return l;
  };
  const dayIndex = new Map(days.map((d, i) => [d, i]));
  /** Rough seconds one more set adds (the exact time model checks every accepted move). */
  const setSecondsOf = (def: ExerciseDefinition, role: Role, restS: number, day: DayState) => {
    const reps = role === "primer" ? 8 : (def.defaults.repMin + def.defaults.repMax) / 2;
    return setSeconds(def, reps) + (day.style === "mostly" ? 30 : restS);
  };
  const knee = (def: ExerciseDefinition) => def.pattern === "squat" || def.pattern === "lunge";
  const patternGroup = (def: ExerciseDefinition) => (knee(def) ? "knee" : countsAsPull(def) ? "pull" : def.pattern);
  type Cand = NonNullable<ReturnType<typeof pickFor>>;
  /**
   * One step of the search. Kinds: +1 / −1 set; drop an exercise; a press with a pull (or a
   * knee-dominant set with a hinge) up or down together; shift a set between two exercises of one
   * pattern; add an exercise from the day's pool; trade a set for a new exercise of the same
   * pattern; swap one exercise for another from the pool.
   */
  interface Move {
    kind: "inc" | "dec" | "drop" | "up2" | "down2" | "shift" | "add" | "trade" | "swap" | "merge";
    a: PickItem | null;
    b: PickItem | null;
    day: DayState | null;
    slot: Slot | null;
    cand: Cand | null;
    n: number;
    est: number;
    /** Undo state. */
    added: PickItem | null;
    at: number;
    pushed: boolean;
  }
  const mv = (kind: Move["kind"], a: PickItem | null, b: PickItem | null, day: DayState | null = null, slot: Slot | null = null, cand: Cand | null = null, n = 0): Move => ({ kind, a, b, day, slot, cand, n, est: 0, added: null, at: -1, pushed: false });
  const takeSlot = (m: Move) => {
    m.at = m.day!.slots.indexOf(m.slot!);
    m.day!.slots.splice(m.at, 1);
  };
  const putSlot = (m: Move) => m.day!.slots.splice(m.at, 0, m.slot!);
  const dropPick = (m: Move, p: PickItem) => {
    const d = dayOf.get(p)!;
    remove(d, p);
    m.pushed = !!p.slot && !d.slots.includes(p.slot);
    if (m.pushed) d.slots.push(p.slot!);
  };
  const undropPick = (m: Move, p: PickItem) => {
    const d = dayOf.get(p)!;
    if (m.pushed) d.slots.splice(d.slots.indexOf(p.slot!), 1);
    restore(d, p);
  };
  const applyMove = (m: Move) => {
    const { a, b } = m;
    switch (m.kind) {
      case "inc":
        a!.sets++;
        break;
      case "dec":
        a!.sets--;
        break;
      case "drop":
        dropPick(m, a!);
        break;
      case "up2":
        a!.sets++;
        b!.sets++;
        break;
      case "down2":
        a!.sets--;
        b!.sets--;
        break;
      case "shift":
        a!.sets--;
        b!.sets++;
        break;
      case "add":
        takeSlot(m);
        m.added = add(m.day!, m.cand!.def, m.slot!.role, m.slot!, m.n, m.cand!.favorite);
        break;
      case "trade":
        a!.sets--;
        takeSlot(m);
        m.added = add(m.day!, m.cand!.def, m.slot!.role, m.slot!, m.n, m.cand!.favorite);
        break;
      case "swap":
        takeSlot(m);
        dropPick(m, a!);
        m.added = add(m.day!, m.cand!.def, m.slot!.role, m.slot!, m.n, m.cand!.favorite);
        break;
      case "merge":
        dropPick(m, a!);
        b!.sets += m.n;
        break;
    }
  };
  const undoMove = (m: Move) => {
    const { a, b } = m;
    switch (m.kind) {
      case "inc":
        a!.sets--;
        break;
      case "dec":
        a!.sets++;
        break;
      case "drop":
        undropPick(m, a!);
        break;
      case "up2":
        a!.sets--;
        b!.sets--;
        break;
      case "down2":
        a!.sets++;
        b!.sets++;
        break;
      case "shift":
        a!.sets++;
        b!.sets--;
        break;
      case "add":
        remove(m.day!, m.added!);
        putSlot(m);
        break;
      case "trade":
        remove(m.day!, m.added!);
        putSlot(m);
        a!.sets++;
        break;
      case "merge":
        b!.sets -= m.n;
        undropPick(m, a!);
        break;
      case "swap":
        remove(m.day!, m.added!);
        undropPick(m, a!);
        putSlot(m);
        break;
    }
  };
  const optimize = () => {
    const dayTime = new Map<DayState, number>();
    for (const d of days) dayTime.set(d, minutesOf(d));
    const totalTime = () => days.reduce((a, d) => a + timeCost(dayTime.get(d)!), 0);
    let current = structCost() + totalTime();
    // A removal may never introduce a new kind of audit error (dropping the only lunge, carry, …).
    const errorKeys = () => new Set([...auditProgram(assemble(), { ...auditCtx, skipTime: true }).errors.map((e) => `${e.code}|${e.message.split(" ")[0]}`), ...floorShort().map((m) => `floor|${m}`), ...(sideDeltShort() ? ["side_delt"] : []), ...(singleLegShort() ? ["single_leg"] : [])]);
    let baseKeys = errorKeys();
    const noNewErrors = () => {
      const keys = errorKeys();
      for (const k of keys) if (!baseKeys.has(k)) return false;
      baseKeys = keys;
      return true;
    };
    const nd = days.length;
    const week = new Float64Array(NM);
    const perDay = new Float64Array(nd * NM);
    const dW = new Float64Array(NM);
    const dD = new Float64Array(nd * NM);
    const dT = new Float64Array(nd);
    const touchedW: number[] = [];
    const touchedD: number[] = [];
    const touchedT: number[] = [];
    for (let iter = 0; iter < 80; iter++) {
      const c = credit();
      ALL_MUSCLE_GROUPS.forEach((m, i) => {
        week[i] = c.week[m];
        for (let d = 0; d < nd; d++) perDay[d * NM + i] = c.perDay[d]![m];
      });
      const ps = patternSets();
      const baseBalance = balanceCost(ps);
      const candCache = new Map<DayState, Map<Slot, ReturnType<typeof pickFor>>>();
      const candOf = (d: DayState, slot: Slot) => {
        let m = candCache.get(d);
        if (!m) candCache.set(d, (m = new Map()));
        if (!m.has(slot)) m.set(slot, pickFor(slot, d.used));
        return m.get(slot)!;
      };
      const work = allPicks().filter((p) => p.role !== "primer" && p.role !== "power");
      const secs = new Map<PickItem, number>(work.map((p) => [p, setSecondsOf(p.def, p.role, p.restS, dayOf.get(p)!)]));
      // Main lifts keep their prescribed set count as the ceiling (the experience rule); the search may trim them.
      const cap = (p: PickItem) => (p.role === "main" ? mainSets : roleMax[p.role]);
      const carries = work.filter((x) => x.role === "carry").length;
      const removable = (p: PickItem) => !p.anchor && !p.favorite && (p.role === "accessory" || p.role === "core" || p.role === "secondary" || (p.role === "carry" && carries > 1));
      const moves: Move[] = [];
      const roomy = work.filter((p) => p.sets < cap(p));
      const spare = work.filter((p) => p.sets > minSets(p));
      // Prune moves that cannot help: more work only for a muscle with room under its band top,
      // a swap or trade only toward a muscle still under its target.
      // Grip and traps (indirect muscles) only get direct work below their floor-level target; a short day never fills with wrist curls.
      const room = (def: ExerciseDefinition) => def.primaryMuscles.some((m) => !targets[m].excluded && c.week[m] < (INDIRECT_MUSCLES.has(m) ? targets[m].target : max(m)));
      const wanted = (def: ExerciseDefinition) => def.primaryMuscles.some((m) => !targets[m].excluded && c.week[m] < targets[m].target - 0.25);
      const over = (def: ExerciseDefinition) => ALL_MUSCLE_GROUPS.some((m) => !targets[m].excluded && c.week[m] > max(m) && (def.primaryMuscles.includes(m) || def.secondaryMuscles.includes(m)));
      const G = new Map(work.map((p) => [p, patternGroup(p.def)]));
      const R = new Map(work.map((p) => [p, room(p.def)]));
      const D = new Map(work.map((p) => [p, dayOf.get(p)!]));
      const O = new Map(work.map((p) => [p, over(p.def)]));
      const balancePair = (a: PickItem, b: PickItem) => {
        const ga = G.get(a);
        const gb = G.get(b);
        return (ga === "push" && gb === "pull") || (ga === "knee" && gb === "hinge");
      };
      for (const p of roomy) if (R.get(p)) moves.push(mv("inc", p, null));
      for (const p of spare) moves.push(mv("dec", p, null));
      for (const p of work) if (removable(p)) moves.push(mv("drop", p, null));
      for (const a of roomy) for (const b of roomy) if (a !== b && balancePair(a, b) && (R.get(a) || R.get(b))) moves.push(mv("up2", a, b));
      for (const a of spare) for (const b of spare) if (a !== b && balancePair(a, b)) moves.push(mv("down2", a, b));
      for (const a of spare) for (const b of roomy) if (a !== b && (R.get(b) || O.get(a)) && (G.get(a) === G.get(b) || D.get(a) === D.get(b))) moves.push(mv("shift", a, b));
      // Consolidate: fold an exercise's sets into another of the same session that trains the same
      // movement or muscle (two two-set rows become one row of four).
      for (const a of work) {
        if (!removable(a) || a.role === "carry") continue;
        for (const b of roomy) {
          if (b === a || !R.get(b) || D.get(b) !== D.get(a) || b.role === "carry" || (b.role === "core") !== (a.role === "core")) continue;
          if (!b.def.primaryMuscles.includes(a.def.primaryMuscles[0]!)) continue;
          moves.push(mv("merge", a, b, null, null, null, Math.min(a.sets, cap(b) - b.sets)));
        }
      }
      for (const d of days) {
        for (const slot of d.slots) {
          if (slot.role === "main" || slot.muscles.every((m) => exclude.has(m))) continue;
          const cd = candOf(d, slot);
          if (!cd || !room(cd.def)) continue;
          moves.push(mv("add", null, null, d, slot, cd, 2));
          const want = wanted(cd.def);
          const g = patternGroup(cd.def);
          for (const a of spare) if (D.get(a) === d && G.get(a) === g && (want || over(a.def))) moves.push(mv("trade", a, null, d, slot, cd, 2));
          for (const p of work) {
            if (D.get(p) !== d || !removable(p) || p.role === "carry" || cd.def.id === p.def.id || !(want || over(p.def))) continue;
            moves.push(mv("swap", p, null, d, slot, cd, Math.max(2, Math.min(p.sets, roleMax[slot.role]))));
          }
        }
      }

      // Cheap estimate: only the muscles, day rows and patterns a move touches; approximate seconds.
      // `mask` marks what a move touches (days, muscles, balance rules) so disjoint moves can be
      // accepted in the same round.
      const info = new Map<PickItem, { di: number; sec: number; ul: Array<[number, number]>; pat: number; trans: number }>();
      for (const p of work) info.set(p, { di: dayIndex.get(dayOf.get(p)!)!, sec: secs.get(p)!, ul: unitList(p.def), pat: patternCode(p.def), trans: transitionSeconds(p.def) });
      const candInfo = new Map<Move["cand"], { ul: Array<[number, number]>; pat: number; perSet: number; trans: number }>();
      let mask = 0;
      const dP = [0, 0, 0, 0, 0];
      const change = (ul: Array<[number, number]>, di: number, sets: number, seconds: number, pat: number) => {
        mask |= 1 << di;
        for (const [mi, u] of ul) {
          if (dW[mi] === 0) touchedW.push(mi);
          dW[mi] = dW[mi]! + u * sets;
          const k = di * NM + mi;
          if (dD[k] === 0) touchedD.push(k);
          dD[k] = dD[k]! + u * sets;
          mask |= 1 << (6 + mi);
        }
        if (dT[di] === 0) touchedT.push(di);
        dT[di] = dT[di]! + (seconds || 1e-9);
        if (pat) {
          dP[pat] = dP[pat]! + sets;
          mask |= 1 << (pat <= 2 ? 20 : 21);
        }
      };
      const masks = new Map<Move, number>();
      const times = days.map((d) => dayTime.get(d)!);
      const baseShape = new Map(days.map((d) => [d, dayShape(d)]));
      /** Change in the session-shape cost (exercise cap, two-set fragments, near-duplicates) of the days a move touches. */
      const shapeDelta = (m: Move): number => {
        const da = m.a ? D.get(m.a)! : null;
        const db = m.b ? D.get(m.b)! : null;
        let delta = 0;
        for (const d of new Set([da, db, m.day].filter((x): x is DayState => !!x))) {
          const items: ShapeItem[] = [];
          for (const p of d.picks) {
            let sets = p.sets;
            if (p === m.a) {
              if (m.kind === "drop" || m.kind === "swap" || m.kind === "merge") continue;
              sets += m.kind === "inc" || m.kind === "up2" ? 1 : -1;
            } else if (p === m.b) sets += m.kind === "merge" ? m.n : m.kind === "down2" ? -1 : 1;
            items.push({ def: p.def, sets, role: p.role });
          }
          if (m.cand && m.day === d) items.push({ def: m.cand.def, sets: m.n, role: m.slot!.role });
          delta += shapeCost(items, capOf(d), mixedDay(d)) - baseShape.get(d)!;
        }
        return delta;
      };
      for (const m of moves) {
        mask = 0;
        dP[1] = dP[2] = dP[3] = dP[4] = 0;
        const A = m.a ? info.get(m.a)! : null;
        const B = m.b ? info.get(m.b)! : null;
        let count = 0;
        switch (m.kind) {
          case "inc":
            change(A!.ul, A!.di, 1, A!.sec, A!.pat);
            break;
          case "dec":
            change(A!.ul, A!.di, -1, -A!.sec, A!.pat);
            break;
          case "drop":
            change(A!.ul, A!.di, -m.a!.sets, -(m.a!.sets * A!.sec + A!.trans), A!.pat);
            count = -1;
            break;
          case "up2":
          case "down2": {
            const s = m.kind === "up2" ? 1 : -1;
            change(A!.ul, A!.di, s, s * A!.sec, A!.pat);
            change(B!.ul, B!.di, s, s * B!.sec, B!.pat);
            break;
          }
          case "shift":
            change(A!.ul, A!.di, -1, -A!.sec, A!.pat);
            change(B!.ul, B!.di, 1, B!.sec, B!.pat);
            break;
          case "merge":
            change(A!.ul, A!.di, -m.a!.sets, -(m.a!.sets * A!.sec + A!.trans), A!.pat);
            change(B!.ul, B!.di, m.n, m.n * B!.sec, B!.pat);
            count = -1;
            break;
          case "add":
          case "trade":
          case "swap": {
            let ci = candInfo.get(m.cand);
            if (!ci) {
              const def = m.cand!.def;
              ci = { ul: unitList(def), pat: patternCode(def), perSet: setSecondsOf(def, m.slot!.role, baseRest(m.slot!.role, def), m.day!), trans: transitionSeconds(def) };
              candInfo.set(m.cand, ci);
            }
            const di = dayIndex.get(m.day!)!;
            change(ci.ul, di, m.n, m.n * ci.perSet + ci.trans, ci.pat);
            if (m.kind === "trade") change(A!.ul, di, -1, -A!.sec, A!.pat);
            if (m.kind === "swap") change(A!.ul, di, -m.a!.sets, -(m.a!.sets * A!.sec + A!.trans), A!.pat);
            else count = 1;
            break;
          }
        }
        let est = EXERCISE_COST * count;
        if (dP[1] || dP[2] || dP[3] || dP[4]) est += balanceCostOf(ps.push + dP[1]!, ps.pull + dP[2]!, ps.hinge + dP[3]!, ps.knee + dP[4]!) - baseBalance;
        for (const mi of touchedW) {
          est += muscleCostAt(mi, week[mi]! + dW[mi]!) - muscleCostAt(mi, week[mi]!);
          dW[mi] = 0;
        }
        for (const k of touchedD) {
          const x = perDay[k]! + dD[k]!;
          if (x > SESSION_SET_SOFT_CAP || perDay[k]! > SESSION_SET_SOFT_CAP) est += capCostAt(k % NM, x) - capCostAt(k % NM, perDay[k]!);
          dD[k] = 0;
        }
        for (const di of touchedT) {
          const t = times[di]!;
          est += timeCost(t + dT[di]! / 60) - timeCost(t);
          dT[di] = 0;
        }
        touchedW.length = 0;
        touchedD.length = 0;
        touchedT.length = 0;
        // The session-shape delta is the costly part: only for moves it could still make worth taking.
        if (est - (m.kind === "inc" || m.kind === "dec" || m.kind === "up2" || m.kind === "down2" || m.kind === "shift" ? SET_MOVE_SHAPE_BOUND : EXERCISE_MOVE_SHAPE_BOUND) < -0.05) est += shapeDelta(m);
        m.est = est;
        if (est < -0.05) masks.set(m, mask);
      }
      const good = moves.filter((m) => m.est < -0.05).sort((x, y) => x.est - y.est);
      let accepted = 0;
      let failed = 0;
      let taken = 0;
      for (const m of good) {
        const mk = masks.get(m)!;
        if (mk & taken) continue;
        applyMove(m);
        const touched = [...new Set([m.day, m.a && dayOf.get(m.a), m.b && dayOf.get(m.b)].filter((d): d is DayState => !!d))];
        const times = touched.map((d) => minutesOf(d));
        const timeOk = touched.every((d, k) => times[k]! <= budgetHi || times[k]! <= dayTime.get(d)!);
        let ok = false;
        if (timeOk) {
          const saved = touched.map((d) => dayTime.get(d)!);
          touched.forEach((d, k) => dayTime.set(d, times[k]!));
          const total = structCost() + totalTime();
          const removes = m.kind === "drop" || m.kind === "swap" || m.kind === "merge";
          ok = total < current - 0.05 && (!removes || noNewErrors());
          if (ok) current = total;
          else touched.forEach((d, k) => dayTime.set(d, saved[k]!));
        }
        if (ok) {
          accepted++;
          taken |= mk;
          // A move that changed which exercises exist invalidates the other candidates' slots.
          if (m.kind === "add" || m.kind === "trade" || m.kind === "swap" || m.kind === "drop" || m.kind === "merge") break;
          continue;
        }
        undoMove(m);
        if (++failed >= 16) break;
      }
      if (accepted === 0) break;
    }
  };

  /** Partners in a superset get equal set counts where one more set keeps the muscle in band (else one fewer). */
  const equalizePairs = () => {
    /** What equal partners are worth: a little extra distance from the target, never a broken band or balance rule. */
    const TOLERANCE = 0.8;
    for (const day of days) {
      const list = exercisesFor(day);
      const groups = new Map<string, PickItem[]>();
      for (const pe of list) {
        if (!pe.supersetGroup) continue;
        const p = day.picks.find((x) => x.def.id === pe.exerciseId);
        if (p && p.role !== "primer" && p.role !== "power") groups.set(pe.supersetGroup, [...(groups.get(pe.supersetGroup) ?? []), p]);
      }
      for (const members of groups.values()) {
        const hi = Math.max(...members.map((p) => p.sets));
        const lo = Math.min(...members.map((p) => p.sets));
        if (hi === lo) continue;
        const was = members.map((p) => p.sets);
        const reset = () => members.forEach((p, k) => (p.sets = was[k]!));
        const base = structCost();
        const options: Array<{ cost: number; apply: () => void }> = [];
        if (members.every((p) => hi <= (p.role === "main" ? mainSets : roleMax[p.role]))) {
          const up = () => members.forEach((p) => (p.sets = hi));
          up();
          const cost = structCost();
          const dayC = credit().perDay[days.indexOf(day)]!;
          if (cost - base <= TOLERANCE && minutesOf(day) <= budgetHi && ALL_MUSCLE_GROUPS.every((m) => dayC[m] <= SESSION_SET_SOFT_CAP)) options.push({ cost, apply: up });
          reset();
        }
        if (members.every((p) => lo >= minSets(p))) {
          const down = () => members.forEach((p) => (p.sets = lo));
          down();
          const cost = structCost();
          if (cost - base <= TOLERANCE) options.push({ cost, apply: down });
          reset();
        }
        const best = options.sort((a, b) => a.cost - b.cost)[0];
        if (best) tryChange(best.apply, reset);
      }
    }
  };

  /**
   * Fix whatever the audit still calls an error (coverage, floors, balance, longevity basics,
   * excess), then the time fit runs again.
   */
  function finalRepair(): number {
    const addSlot = (slots: Slot[], pred?: (d: ExerciseDefinition) => boolean): boolean => {
      for (const day of byRoom()) {
        for (const slot of slots) {
          const c = pickFor(slot, day.used);
          if (c && (!pred || pred(c.def))) {
            add(day, c.def, slot.role, `${slot.key}_fix`, 2, c.favorite);
            return true;
          }
        }
      }
      return false;
    };
    let audit = auditProgram(assemble(), { ...auditCtx, skipTime: true });
    for (let g = 0; g < 12; g++) {
      const e = audit.errors[0];
      if (!e) break;
      let fixed = false;
      if (e.code === "below_floor") {
        const row = audit.volume.find((r) => r.status === "below_floor" && MAJOR_MUSCLES.has(r.muscle));
        if (row) {
          const up = allPicks().filter((p) => p.def.primaryMuscles.includes(row.muscle) && p.role !== "primer" && p.role !== "power" && p.sets < roleMax[p.role]).sort((a, b) => a.sets - b.sets)[0];
          if (up) {
            up.sets++;
            fixed = true;
          } else {
            const slot = [CORE, HAM, QUAD, GLUTE, DELT, PUSH_V, REAR, PULL_H2, PUSH_H2, LUNGE].filter((sl) => sl.muscles.includes(row.muscle));
            fixed = addSlot(slot, (d) => d.primaryMuscles.includes(row.muscle));
          }
        }
      } else if (e.code === "bracing_core") fixed = addSlot([CORE, CORE_B], isBracingCore);
      else if (e.code === "carry") fixed = addSlot([CARRY]);
      else if (e.code === "power") fixed = addSlot([age >= 60 ? POWER_OLDER : POWER]);
      else if (e.code === "unilateral_lower") fixed = addSlot([LUNGE, SL_HINGE], isUnilateralLower);
      else if (e.code === "pull_vs_push") {
        const down = adjustable("push", false).find((p) => p.role !== "main");
        const up = adjustable("pull", true)[0];
        if (down) {
          down.sets--;
          fixed = true;
        } else if (up) {
          up.sets++;
          fixed = true;
        } else fixed = addSlot([REAR, PULL_H2, PULL_V]);
      } else if (e.code === "hinge_vs_knee") {
        const ps = patternSets();
        const up = adjustable(ps.hinge < ps.knee ? "hinge" : ["squat", "lunge"], true)[0];
        if (up) {
          up.sets++;
          fixed = true;
        } else fixed = addSlot([ps.hinge < ps.knee ? HINGE_SEC : LUNGE]);
      } else if (e.code === "coverage") {
        const slot = /squat or lunge/.test(e.message) ? [SQUAT_SEC, LUNGE] : /hinge/.test(e.message) ? [HINGE_SEC] : /push/.test(e.message) ? [PUSH_H2, PUSH_V] : [PULL_H2, PULL_V];
        fixed = addSlot(slot);
      } else if (e.code === "excessive" || e.code === "session_cap") {
        const { week, perDay } = credit();
        const over = ALL_MUSCLE_GROUPS.filter((m) => !targets[m].excluded && (week[m] > max(m) * 1.5 || perDay.some((d) => d[m] > 14)));
        const p = allPicks()
          .filter((x) => x.role !== "primer" && x.role !== "power" && x.sets > minSets(x) && x.def.primaryMuscles.some((m) => over.includes(m)))
          .sort((a, b) => b.sets - a.sets)[0];
        if (p) {
          p.sets--;
          fixed = true;
        }
      }
      if (!fixed) break;
      audit = auditProgram(assemble(), { ...auditCtx, skipTime: true });
    }
    // Every muscle the equipment can train directly gets the minimum effective dose (sessions past the compact length).
    for (const m of floorShort()) {
      const up = allPicks().filter((p) => p.def.primaryMuscles.includes(m) && p.role !== "primer" && p.role !== "power" && p.sets < roleMax[p.role]).sort((a, b) => a.sets - b.sets)[0];
      if (up) up.sets += Math.min(roleMax[up.role] - up.sets, Math.ceil(MIN_EFFECTIVE_SETS - credit().week[m]));
      else addSlot(FLOOR_SLOTS.filter((sl) => sl.muscles.includes(m)), (d) => d.primaryMuscles.includes(m));
    }
    if (sideDeltShort()) addSlot([DELT], isSideDelt);
    if (singleLegShort()) addSlot([LUNGE, SL_HINGE], isUnilateralLower);
    return audit.errors.length + floorShort().length + Number(sideDeltShort()) + Number(singleLegShort());
  }

  /**
   * The exercise cap is hard: a session still over it (repairs add two-set exercises) folds its
   * least useful exercise into a related one, or drops it, whichever leaves the week closest to
   * its bands — never a main lift or a favourite, a day anchor only when nothing else can go, and never at the cost of a new
   * audit error.
   */
  const ANCHOR_DROP_COST = 1000;
  const enforceCap = () => {
    const setCap = (p: PickItem) => (p.role === "main" ? mainSets : roleMax[p.role]);
    for (const day of days) {
      for (let g = 0; g < 8 && workCountOf(day) > capOf(day); g++) {
        const work = day.picks.filter((p) => p.role !== "primer" && p.role !== "power");
        const before = errorCount();
        let best: { cost: number; a: PickItem; b: PickItem | null; k: number } | null = null;
        for (const a of work) {
          // A day's secondary anchor (the overhead press of a full-body B day) may go when nothing else can.
          if (a.favorite || a.role === "main") continue;
          const intos = work.filter(
            (b) => b !== a && b.role !== "carry" && (b.role === "core") === (a.role === "core") && b.sets < setCap(b) && b.def.primaryMuscles.includes(a.def.primaryMuscles[0]!),
          );
          for (const b of [null, ...intos]) {
            const k = b ? Math.min(a.sets, setCap(b) - b.sets) : 0;
            remove(day, a);
            if (b) b.sets += k;
            const ok = errorCount() <= before;
            const cost = structCost() + (a.anchor ? ANCHOR_DROP_COST : 0);
            if (b) b.sets -= k;
            restore(day, a);
            if (ok && (!best || cost < best.cost)) best = { cost, a, b, k };
          }
        }
        if (!best) break;
        remove(day, best.a);
        if (best.b) best.b.sets += best.k;
      }
    }
  };

  fitTime();
  const signature = () => days.map((d) => d.picks.map((p) => `${p.def.id}:${p.sets}`).join(",")).join("/");
  for (let round = 0; round < 4; round++) {
    optimize();
    equalizePairs();
    const before = signature();
    finalRepair();
    enforceCap();
    const errors = errorCount();
    fitTime();
    // Repairs and time trims change the week: search again until nothing moves.
    if (signature() === before && errors === 0 && days.every((d) => minutesOf(d) <= limit)) break;
  }
  // A day still short with its volume full gets fuller rests (still within normal practice).
  for (const day of days) {
    for (let guard = 0; guard < 12 && minutesOf(day) < minutes * 0.9; guard++) {
      const restable = day.picks.filter((p) => p.restS < restCap[p.role] && p.role !== "primer");
      if (restable.length === 0) break;
      for (const p of restable) p.restS = Math.min(restCap[p.role], p.restS + 15);
      if (minutesOf(day) > budgetHi) {
        for (const p of restable) p.restS -= 15;
        break;
      }
    }
  }

  // ── assemble ──
  const finalDays = days.map((d) => exercisesFor(d));
  const program = buildProgram(finalDays);
  const audit = auditProgram(program, { ...auditCtx, sessionMinutes: minutes });
  const dayMinutes = audit.dayMinutes.map((d) => d.minutes);
  // Core is left out: every compound trains it, so a low direct count is not a time problem.
  const belowBand = audit.volume.filter((r) => MAJOR_MUSCLES.has(r.muscle) && r.muscle !== "core" && r.status !== "excluded" && r.sets < r.min - 0.01).map((r) => r.muscle);
  const underTime = dayMinutes.some((m) => m < minutes * 0.9);
  const timeBound = dayMinutes.some((m) => m >= minutes * 0.9);
  const minimumDose = belowBand.length > 0 && (timeBound || compact);
  const shortDays = underTime;
  const notes: string[] = [];
  const primerDays = longevity ? days.filter((d) => d.picks.filter((p) => p.role === "primer").length >= 2).map((d) => d.tpl.label) : [];
  const rotated = longevity && primerDays.length < nDays;
  if (minimumDose) {
    const names = belowBand.map((m) => m.replace(/^\w/, (c) => c.toUpperCase()));
    const list = names.length <= 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
    notes.push(
      `${minutes}-minute sessions: this is a minimum-dose plan — ${compact ? "two hard sets of the essentials" : "the essentials first"}, enough to keep making progress, with ${list} below their ideal weekly volume because that is what fits the time.`,
    );
  }
  if (rotated) notes.push(`To fit ${minutes} minutes the full McGill primer runs on ${primerDays.join(" and ") || "one day"}, one primer movement on the other days, and the carry and power work alternate across the week.`);
  if (shortDays) notes.push(`Some days finish under ${minutes} minutes: more sets would push weekly volume past what you can recover from at your level.`);
  program.summary = [program.summary, ...notes].join(" ");
  return { program, audit, dayMinutes, minimumDose, shortDays, notes, belowBand, fullPrimerDays: rotated ? primerDays : undefined };

  function buildProgram(dayExercises: ProgramExercise[][]): Program {
    const programDays: ProgramDay[] = dayExercises.map((exercises, dayIndex) => {
      const focusMuscles: MuscleGroup[] = [];
      for (const pe of exercises) {
        if (pe.role === "primer") continue;
        for (const m of getExercise(pe.exerciseId)!.primaryMuscles) if (!focusMuscles.includes(m)) focusMuscles.push(m);
      }
      return {
        id: `${id}:d${dayIndex + 1}`,
        label: plan.days[dayIndex]!.label,
        focus: (focusMuscles.length > 0 ? focusMuscles : (["core"] as MuscleGroup[])).slice(0, 5),
        exercises: exercises.length > 0 ? exercises : [safeExercise()],
      };
    });
    const goalText: Record<Profile["goal"], string> = {
      longevity: "longevity",
      build_muscle: "muscle",
      increase_strength: "strength",
      get_lean: "leanness",
      general_fitness: "general fitness",
    };
    return {
      id,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      name: `${plan.name} · ${preferences.daysPerWeek} days`,
      summary: `A ${preferences.daysPerWeek}-day ${plan.name.toLowerCase()} plan for ${goalText[goal]}, ${minutes}-minute sessions, built for your equipment.`,
      description:
        "Generated by Credo's training engine from your goal, experience, schedule and equipment. Weekly sets per muscle are budgeted inside an evidence-based band, every working set aims for 1–2 reps in reserve, loads and reps progress from what you log, accessories rotate every few weeks, and a lighter deload week follows every six training weeks.",
      source: "adaptive",
      libraryId: null,
      goal,
      difficulty: exp,
      daysPerWeek: preferences.daysPerWeek,
      days: programDays,
      progression: exp === "beginner" ? "linear" : emphasis === "hypertrophy" || (emphasis === "balanced" && exp === "intermediate") ? "double" : "undulating",
      blockWeeks: DEFAULT_BLOCK_WEEKS,
    };
  }

  function safeExercise(): ProgramExercise {
    const d =
      ["plank", "push_up", "bodyweight_squat", "glute_bridge", "dead_bug"].map((sid) => getExercise(sid)).find((x) => x && !avoid.has(x.id) && !x.primaryMuscles.some((m) => exclude.has(m))) ??
      getExercise("plank")!;
    return { exerciseId: d.id, sets: 2, repMin: d.defaults.repMin, repMax: d.defaults.repMax, restS: 45, role: "core", progression: progressionModeFor(d, "core", exp, emphasis) };
  }
}
