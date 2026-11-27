/**
 * Rule-based adaptive program generator (PROGRAMMING.md §3.3 and "Lifter preferences").
 *
 *  1. Split from days/week and the split preference (2/3/4 days are first-class).
 *  2. Each day is a template: anchors (primer for longevity, one or two main lifts, the carry and
 *     a weekly power movement where the goal calls for them) and an ordered pool of slots.
 *  3. Remaining slots are filled by weekly volume deficit: round-robin over the days, each day
 *     takes the slot whose muscles are furthest below their weekly target, counting what the
 *     other days already provide. Sets come from the deficit (2–5), never past the band top or
 *     ~10 hard sets for one muscle in one session.
 *  4. Each day is fitted to the session length (±10%) with the time model: supersets per the
 *     lifter's style, then trimming accessory sets toward the band floor, dropping the lowest
 *     priority accessories, shortening accessory rests. Main lifts, the primer and the carry are
 *     never dropped. Short days get extra sets inside the bands, then fuller rests.
 *  5. Balance and coverage are repaired against the audit; the result must pass it.
 *
 * Favourites dominate: a favourite that fits a slot (available, the slot's pattern and muscles,
 * not already in the session) always wins it — over the difficulty filter, staples and the
 * preference lists — and slots a favourite fits are filled first. Among fitting favourites the
 * least used this week, then the least recently trained, wins. Avoided exercises never appear.
 */
import { EXERCISES, difficultyRank, getExercise, isAvailable } from "../catalog/exercises";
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
  Timestamp,
  TrainingEmphasis,
} from "../types";
import { ageFrom } from "../units";
import type { ExercisePreferences } from "../selectors/exercises";
import { emphasisForGoal, isBracingCore, isUnilateralLower, progressionModeFor, roleRank } from "./roles";
import { applySupersetStyle, supersetStyleOf } from "./supersets";
import { estimateSessionMinutes } from "./time";
import { MAJOR_MUSCLES, MIN_EFFECTIVE_SETS, SESSION_SET_SOFT_CAP, auditProgram, creditSets, volumeTargets, zeroMuscles, type ProgramAudit } from "./volume";
import { defaultRepRange, repRangeFor } from "./weights";

/** Rationale on a ProgramExercise / WorkoutExercise chosen because the user favourited it. */
export const FAVORITE_RATIONALE = "Because it's a favourite";

/** Weeks of training before each deload week (owner rule: deload after six weeks). */
export const DEFAULT_BLOCK_WEEKS = 6;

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
  core: ["pallof_press", "band_pallof_press", "dead_bug", "hanging_knee_raise", "plank", "cable_woodchop", "plank_shoulder_tap", "hollow_hold", "side_plank"],
  carry: ["farmer_carry", "kb_farmer_carry", "trap_bar_carry", "suitcase_carry", "kb_rack_carry", "farmer_march", "bear_crawl"],
  power: ["kettlebell_swing", "med_ball_slam", "med_ball_chest_pass", "box_jump", "jump_squat", "db_push_press", "broad_jump", "kb_clean", "clap_push_up", "skater_jump"],
  powerOlder: ["med_ball_chest_pass", "kettlebell_swing", "med_ball_slam", "db_push_press", "box_jump", "jump_squat", "skater_jump"],
  traps: ["shrug", "db_shrug", "trap_bar_shrug", "prone_y_raise"],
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
const BI = s("biceps", "accessory", ["isolation"], ["biceps"]);
const TRI = s("triceps", "accessory", ["isolation", "push"], ["triceps"]);
const CORE = s("core", "core", ["core"], ["core"]);
const CARRY = s("carry", "carry", ["carry"], ["forearms", "traps", "core"]);
const POWER = s("power", "power", ["power", "hinge"], ["glutes", "hamstrings", "quads", "chest", "core", "shoulders"]);
const POWER_OLDER = s("powerOlder", "power", ["power", "hinge"], ["glutes", "hamstrings", "quads", "chest", "core", "shoulders"], "power");
const TRAPS = s("traps", "accessory", ["isolation"], ["traps"]);
const sec = (sl: Slot, k: string): Slot => ({ ...sl, key: k });

export interface DayTemplate {
  label: string;
  /** Main lifts, always placed. */
  anchors: Slot[];
  /** Candidate slots in priority order. */
  slots: Slot[];
  /** Lower-body-heavy day (gets the carry and power on non-full-body splits). */
  lower: boolean;
}

const ARMS = [BI, TRI, DELT, REAR, CALF, CORE];
// Anchors: main lifts first, then the secondary compounds every such day needs (a full-body day
// always pushes, pulls, squats or hinges). Slots: the pool the volume-deficit fill draws from.
const FULL_A: DayTemplate = { label: "Full Body A", lower: true, anchors: [SQUAT_MAIN, PUSH_H, PULL_H], slots: [HINGE_SEC, sec(PUSH_H2, "push2"), PULL_V, LUNGE, PUSH_V, REAR, BI, TRI, HAM, CALF, DELT, CORE, GLUTE] };
const FULL_B: DayTemplate = { label: "Full Body B", lower: true, anchors: [HINGE_MAIN, PULL_V_MAIN, PUSH_V], slots: [PUSH_H2, LUNGE, PULL_H2, QUAD, HAM, DELT, BI, TRI, CALF, REAR, CORE, GLUTE] };
const FULL_C: DayTemplate = { label: "Full Body C", lower: true, anchors: [SQUAT_SEC_MAIN, PULL_H_MAIN, PUSH_H2], slots: [HINGE_SEC, LUNGE, PULL_V, sec(PUSH_V, "pushv2"), GLUTE, DELT, TRI, BI, CALF, REAR, HAM, CORE] };
const FULL_D: DayTemplate = { label: "Full Body D", lower: true, anchors: [{ ...HINGE_SEC, key: "hingeSecMain", role: "main" }, PUSH_V_MAIN, PULL_V], slots: [PUSH_H2, PULL_H2, LUNGE, QUAD, BI, TRI, DELT, CALF, REAR, GLUTE, CORE] };
const UPPER_A: DayTemplate = { label: "Upper A", lower: false, anchors: [PUSH_H, PULL_H_MAIN, PULL_V], slots: [PUSH_V, DELT, TRI, BI, REAR, sec(PUSH_H2, "push2"), sec(PULL_H2, "pull2"), TRAPS, CORE] };
const UPPER_B: DayTemplate = { label: "Upper B", lower: false, anchors: [PUSH_V_MAIN, PULL_V_MAIN, PULL_H2], slots: [PUSH_H2, REAR, BI, TRI, DELT, sec(PULL_H, "pull3"), TRAPS, CORE] };
const LOWER_A: DayTemplate = { label: "Lower A", lower: true, anchors: [SQUAT_MAIN, HINGE_SEC], slots: [LUNGE, HAM, CALF, GLUTE, QUAD, CORE] };
const LOWER_B: DayTemplate = { label: "Lower B", lower: true, anchors: [HINGE_MAIN, LUNGE], slots: [SQUAT_SEC, QUAD, HAM, GLUTE, CALF, CORE] };
const PUSH_DAY: DayTemplate = { label: "Push", lower: false, anchors: [PUSH_H, PUSH_V], slots: [PUSH_H2, DELT, TRI, sec(TRI, "triceps2"), sec(DELT, "delts2"), CORE] };
const PULL_DAY: DayTemplate = { label: "Pull", lower: false, anchors: [PULL_H_MAIN, PULL_V], slots: [PULL_H2, REAR, BI, TRAPS, sec(BI, "biceps2"), CORE] };
const LEGS: DayTemplate = { label: "Legs", lower: true, anchors: [SQUAT_MAIN, HINGE_SEC], slots: [LUNGE, QUAD, HAM, GLUTE, CALF, CORE] };
/** Push + knee-dominant lower body (squat, lunge, quads). */
const PUSH_KNEE: DayTemplate = { label: "Push + Squat", lower: true, anchors: [SQUAT_MAIN, PUSH_H, PUSH_V], slots: [LUNGE, QUAD, PUSH_H2, DELT, TRI, CALF, sec(TRI, "triceps2"), CORE] };
/** Pull + hip-dominant lower body (hinge, hamstrings, glutes). */
const PULL_HIP: DayTemplate = { label: "Pull + Hinge", lower: true, anchors: [HINGE_MAIN, PULL_H_MAIN, PULL_V], slots: [HAM, GLUTE, REAR, BI, PULL_H2, TRAPS, sec(BI, "biceps2"), CORE] };
void ARMS;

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
function candidatesFor(slot: Slot): ExerciseDefinition[] {
  const key = `${slot.key}|${slot.patterns.join(",")}|${slot.muscles.join(",")}|${slot.prefer.join(",")}`;
  let c = CANDIDATES.get(key);
  if (!c) {
    const fits = (def: ExerciseDefinition) => slot.patterns.includes(def.pattern) && def.primaryMuscles.some((m) => slot.muscles.includes(m));
    const fallback = EXERCISES.filter(fits).sort((a, b) => Number(b.compound) - Number(a.compound) || a.name.localeCompare(b.name));
    const ordered = [...slot.prefer.map((pid) => getExercise(pid)).filter((d): d is ExerciseDefinition => !!d), ...fallback];
    const seen = new Set<Id>();
    c = ordered.filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true)));
    CANDIDATES.set(key, c);
  }
  return c;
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
  /** Time forced weekly volume below a muscle's band, or a day over the session length. */
  minimumDose: boolean;
  /** A day came in under the session length because more sets would exceed the volume bands. */
  shortDays: boolean;
  /** Lines added to the summary. */
  notes: string[];
}

interface PickItem {
  def: ExerciseDefinition;
  role: Role;
  slotKey: string;
  focus: boolean;
  favorite: boolean;
  sets: number;
  restS: number;
  order: number;
}

interface DayState {
  tpl: DayTemplate;
  picks: PickItem[];
  used: Set<Id>;
  slots: Slot[];
  closed: boolean;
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
  const fits = (def: ExerciseDefinition, slot: Slot) => slot.patterns.includes(def.pattern) && def.primaryMuscles.some((m) => slot.muscles.includes(m));

  function favoriteFor(slot: Slot, used: Set<Id>): ExerciseDefinition | null {
    const ok = favorites.filter((d) => fits(d, slot) && usable(d, 2) && !used.has(d.id));
    ok.sort(
      (a, b) =>
        (weekUses.get(a.id) ?? 0) - (weekUses.get(b.id) ?? 0) ||
        (lastUsed?.get(a.id) ?? -1) - (lastUsed?.get(b.id) ?? -1) ||
        favorites.indexOf(a) - favorites.indexOf(b),
    );
    return ok[0] ?? null;
  }

  function choose(slot: Slot, used: Set<Id>): ExerciseDefinition | null {
    const candidates = candidatesFor(slot);
    // Lifters 60+ get the lightest loaded power option on the list, even one level up in difficulty.
    const ranks = slot.role === "power" && age >= 60 ? [Math.min(2, difficultyRank(exp) + 1), 2] : [difficultyRank(exp), 2];
    for (const maxRank of ranks) {
      const ok = candidates.filter((d) => usable(d, maxRank) && !used.has(d.id));
      if (ok.length === 0) continue;
      if (slot.role === "main") return ok[0] ?? null;
      return ok.find((d) => !weekUses.has(d.id)) ?? ok[0] ?? null;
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
  const mainSets = Math.min(5, Math.max(3, { beginner: 3, intermediate: 4, advanced: 5 }[exp] + (emphasis === "strength" ? 1 : 0) - highFrequency));
  const short = minutes <= 30;
  const roleMax: Record<Role, number> = { primer: 2, power: 3, main: 5, secondary: emphasis === "strength" ? 4 : 4, accessory: emphasis === "strength" ? 3 : 4, core: 3, carry: 3 };
  function baseRest(role: Role, def: ExerciseDefinition): number {
    switch (role) {
      case "primer":
        return 20;
      case "main":
        return emphasis === "strength" ? (exp === "advanced" ? 240 : 180) : emphasis === "hypertrophy" ? 120 : 150;
      case "secondary":
        return def.compound ? (emphasis === "strength" ? 150 : emphasis === "hypertrophy" ? 90 : 120) : 75;
      case "power":
        return 90;
      case "carry":
        return 90;
      case "core":
        return 45;
      default:
        return emphasis === "strength" ? 75 : 60;
    }
  }
  /** Short days may lengthen rest up to these (still within normal practice for the role). */
  const restCap: Record<Role, number> = { primer: 30, power: 120, main: emphasis === "strength" ? 240 : 180, secondary: 150, accessory: 90, core: 60, carry: 120 };

  const add = (day: DayState, def: ExerciseDefinition, role: Role, slotKey: string, sets: number, favorite: boolean): PickItem => {
    const p: PickItem = { def, role, slotKey, focus: def.primaryMuscles.some((m) => focus.includes(m)), favorite, sets, restS: baseRest(role, def), order: order++ };
    day.picks.push(p);
    day.used.add(def.id);
    weekUses.set(def.id, (weekUses.get(def.id) ?? 0) + 1);
    return p;
  };
  const restore = (p: PickItem) => {
    const day = days.find((d) => d.tpl === dayOf.get(p))!;
    day.picks.push(p);
    day.used.add(p.def.id);
    weekUses.set(p.def.id, (weekUses.get(p.def.id) ?? 0) + 1);
  };
  const dayOf = new Map<PickItem, DayTemplate>();
  const remove = (day: DayState, p: PickItem) => {
    dayOf.set(p, day.tpl);
    day.picks.splice(day.picks.indexOf(p), 1);
    day.used.delete(p.def.id);
    weekUses.set(p.def.id, (weekUses.get(p.def.id) ?? 1) - 1);
  };

  // ── 1–2: anchors ──
  const days: DayState[] = plan.days.map((tpl) => ({ tpl, picks: [], used: new Set<Id>(), slots: [...tpl.slots], closed: false }));
  const fullBody = plan.days.every((d) => d.label.startsWith("Full"));
  days.forEach((day, di) => {
    if (longevity) {
      for (const mid of MCGILL_IDS) {
        const d = getExercise(mid)!;
        if (avoid.has(d.id) || d.primaryMuscles.some((m) => exclude.has(m))) continue;
        add(day, d, "primer", "primer", short ? 1 : 2, favorites.includes(d));
      }
    }
    for (const slot of day.tpl.anchors) {
      if (slot.muscles.every((m) => exclude.has(m))) continue;
      const c = pickFor(slot, day.used);
      if (!c) continue;
      if (slot.role === "main") add(day, c.def, "main", slot.key, mainSets, c.favorite);
      else add(day, c.def, slot.role, slot.key, short ? 2 : 3, c.favorite);
    }
    const wantsCarry = longevity ? fullBody || day.tpl.lower || di === days.length - 1 : goal === "general_fitness" && di === days.length - 1;
    if (wantsCarry) {
      const c = pickFor(CARRY, day.used);
      if (c) add(day, c.def, "carry", "carry", 2, c.favorite);
    }
    day.slots = day.slots.filter((sl) => sl.role !== "carry");
  });
  // One power movement a week for health goals and lifters 60+ (on the first lower/full day).
  if (healthGoal || age >= 60) {
    const day = days.find((d) => d.tpl.lower) ?? days[0]!;
    const c = pickFor(age >= 60 ? POWER_OLDER : POWER, day.used);
    if (c) add(day, c.def, "power", "power", short ? 2 : 3, c.favorite);
  }

  // ── volume bookkeeping ──
  const credit = () => {
    const week = zeroMuscles();
    const perDay = days.map((d) => {
      const m = zeroMuscles();
      for (const p of d.picks) if (p.role !== "primer" && p.role !== "power") creditSets(m, p.def, p.sets);
      return m;
    });
    for (const d of perDay) for (const k of Object.keys(week) as MuscleGroup[]) week[k] += d[k];
    return { week, perDay };
  };
  const exercisesFor = (day: DayState): ProgramExercise[] => {
    const ordered = [...day.picks].sort((a, b) => roleRank(a.role) - roleRank(b.role) || (a.role === "primer" ? MCGILL_IDS.indexOf(a.def.id as never) - MCGILL_IDS.indexOf(b.def.id as never) : largestMuscleRank(a.def) - largestMuscleRank(b.def)));
    const list = ordered.map((p) => prescribe(p));
    alternate(day, list);
    return applySupersetStyle(list, style, { emphasis });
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
  // Memoised: the fill and fit loops ask for the same day many times.
  const minutesOf = (day: DayState) => {
    const key = `${days.indexOf(day)}|${day.picks.map((p) => `${p.def.id}:${p.sets}:${p.restS}:${p.role}`).join(",")}|${days.map((d) => d.picks.map((p) => p.def.id).join(".")).join("/")}`;
    let m = minuteCache.get(key);
    if (m === undefined) {
      m = estimateSessionMinutes(exercisesFor(day), { age });
      minuteCache.set(key, m);
    }
    return m;
  };

  function prescribe(p: PickItem): ProgramExercise {
    const def = p.def;
    let { repMin, repMax } = repRangeFor(def, { repRange, role: p.role, age });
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
  const budgetHi = minutes * 1.08;

  /** Days (index ≥ from in round order) that still have a slot training muscle m. */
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
    for (const m of Object.keys(c) as MuscleGroup[]) {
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
    let sets = Math.max(2, Math.min(roleMax[role], Math.round(need)));
    while (sets > 2 && def.primaryMuscles.some((m) => weekC[m] + sets > max(m) + 1 || dayC[m] + sets > SESSION_SET_SOFT_CAP)) sets--;
    return sets;
  }

  // ── 3: fill by deficit, round-robin ──
  for (let guard = 0; guard < 40; guard++) {
    let added = false;
    for (const day of days) {
      if (day.closed) continue;
      const { week: weekC, perDay } = credit();
      const dayC = perDay[days.indexOf(day)]!;
      let best: { slot: Slot; def: ExerciseDefinition; favorite: boolean; score: number; sets: number } | null = null;
      for (const slot of day.slots) {
        if (slot.muscles.every((m) => exclude.has(m))) continue;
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
      const p = add(day, best.def, best.slot.role, best.slot.key, best.sets, best.favorite);
      while (minutesOf(day) > budgetHi && p.sets > 2) p.sets--;
      if (minutesOf(day) > budgetHi) {
        remove(day, p);
        // Favourites keep trying smaller slots; others close the day when nothing fits.
        if (!day.slots.some((sl) => sl.role === "core" || sl.role === "accessory")) day.closed = true;
        continue;
      }
      added = true;
    }
    if (!added) break;
  }

  // ── 5: requirements and balance repairs ──
  const allPicks = () => days.flatMap((d) => d.picks);
  const assemble = (): Program => buildProgram(days.map((d) => exercisesFor(d)));
  const auditCtx = { goal, experience: exp, emphasis, focusMuscles: focus, excludeMuscles: [...exclude], equipment, age };
  const errorCount = () => auditProgram(assemble(), { ...auditCtx, skipTime: true }).errors.length;
  let baseErrors = 0;
  const tryChange = (apply: () => void, undo: () => void): boolean => {
    const before = errorCount();
    apply();
    const e = errorCount();
    if (e > before) {
      undo();
      return false;
    }
    baseErrors = e;
    return true;
  };
  const ensure = (has: () => boolean, slots: Slot[], dayPref: (d: DayState) => boolean) => {
    if (has()) return;
    const order2 = [...days].sort((a, b) => Number(dayPref(b)) - Number(dayPref(a)) || minutesOf(a) - minutesOf(b));
    for (const day of order2) {
      for (const slot of slots) {
        const c = pickFor(slot, day.used);
        if (c && c.def && (slot.role !== "core" || isBracingCore(c.def)) && (slot !== LUNGE || isUnilateralLower(c.def))) {
          add(day, c.def, slot.role, slot.key, 2, c.favorite);
          return;
        }
      }
    }
  };
  if (healthGoal) {
    ensure(() => allPicks().some((p) => isBracingCore(p.def)), [CORE, { ...CORE, key: "core_b", prefer: ["dead_bug", "plank", "side_plank", "bird_dog", "band_pallof_press", "plank_shoulder_tap", "bear_plank"] }], (d) => d.tpl.lower);
    ensure(() => allPicks().some((p) => p.def.pattern === "carry"), [CARRY], (d) => d.tpl.lower);
    ensure(() => allPicks().some((p) => p.role === "power" || p.def.pattern === "power" || (p.def.tags ?? []).includes("power")), [age >= 60 ? POWER_OLDER : POWER], (d) => d.tpl.lower);
  }
  if (!["quads", "glutes", "hamstrings"].every((m) => exclude.has(m as MuscleGroup))) {
    ensure(() => allPicks().some((p) => isUnilateralLower(p.def)), [LUNGE, { ...HINGE_SEC, key: "sl_hinge", prefer: ["single_leg_rdl", "b_stance_rdl", "single_leg_glute_bridge", "kb_single_leg_deadlift"] }], (d) => d.tpl.lower);
  }

  const patternSets = () => {
    const out = { push: 0, pull: 0, hinge: 0, knee: 0 };
    for (const p of allPicks()) {
      if (p.role === "primer" || p.role === "power") continue;
      if (p.def.pattern === "push") out.push += p.sets;
      else if (p.def.pattern === "pull") out.pull += p.sets;
      else if (p.def.pattern === "hinge") out.hinge += p.sets;
      else if (p.def.pattern === "squat" || p.def.pattern === "lunge") out.knee += p.sets;
    }
    return out;
  };
  const adjustable = (pattern: MovementPattern | MovementPattern[], up: boolean) => {
    const pats = Array.isArray(pattern) ? pattern : [pattern];
    return allPicks()
      .filter((p) => pats.includes(p.def.pattern) && p.role !== "primer" && p.role !== "power")
      .filter((p) => (up ? p.sets < roleMax[p.role] : p.sets > (p.role === "main" ? 3 : 2)))
      .sort((a, b) => (up ? a.sets - b.sets : b.sets - a.sets) || roleRank(b.role) - roleRank(a.role));
  };
  const backOk = !exclude.has("back");
  const lowerOk = !["quads", "hamstrings", "glutes"].every((m) => exclude.has(m as MuscleGroup));
  /** Add a face pull / rear-delt row to the day with the most time left, if it fits. */
  const addRearPull = (): boolean => {
    for (const day of [...days].sort((x, y) => minutesOf(x) - minutesOf(y))) {
      const c = pickFor(REAR, day.used);
      if (!c || c.def.pattern !== "pull") continue;
      const p = add(day, c.def, "accessory", "rear_fix", 2, c.favorite);
      if (minutesOf(day) <= minutes * 1.08) return true;
      remove(day, p);
    }
    return false;
  };
  /** Push ≤ pull and hinge within 30% of squat + lunge, by moving sets (and adding a slot if allowed). */
  const repairBalance = (allowAdd: boolean) => {
    const roomy = (p: PickItem) => {
      const day = days.find((d) => d.picks.includes(p))!;
      const { week } = credit();
      return minutesOf(day) <= minutes * 1.05 && p.def.primaryMuscles.every((m) => week[m] + 1 <= max(m) * 1.2);
    };
    for (let g = 0; g < 16 && backOk; g++) {
      const ps = patternSets();
      if (ps.pull >= ps.push) break;
      const down = adjustable("push", false).find((p) => p.role !== "main");
      const up = adjustable("pull", true).find(roomy);
      const spare = allPicks().filter((p) => p.def.pattern === "push" && p.role !== "main" && p.sets <= 2).sort((a, b) => b.order - a.order)[0];
      if (up && (!down || g % 2 === 0)) up.sets++;
      else if (down) down.sets--;
      else if (addRearPull()) continue;
      else if (spare && patternSets().push - spare.sets >= 1 && tryChange(() => remove(days.find((d) => d.picks.includes(spare))!, spare), () => restore(spare))) continue;
      else if (allowAdd) {
        const day = [...days].sort((x, y) => minutesOf(x) - minutesOf(y))[0]!;
        const c = pickFor(REAR, day.used) ?? pickFor(PULL_H2, day.used);
        if (!c) break;
        add(day, c.def, "accessory", "rear_fix", 2, c.favorite);
      } else break;
    }
    for (let g = 0; g < 16 && lowerOk; g++) {
      const ps = patternSets();
      const hi = Math.max(ps.hinge, ps.knee);
      if (hi === 0 || Math.abs(ps.hinge - ps.knee) / hi <= 0.3) break;
      const hingeLow = ps.hinge < ps.knee;
      const up = adjustable(hingeLow ? "hinge" : ["squat", "lunge"], true).find(roomy);
      const down = adjustable(hingeLow ? ["squat", "lunge"] : "hinge", false).find((p) => p.role !== "main");
      if (up && (!down || g % 2 === 0)) up.sets++;
      else if (down) down.sets--;
      else if (allowAdd) {
        const pat = hingeLow ? "hinge" : "lunge";
        const has = (d: DayState) => Number(d.picks.some((p) => p.def.pattern === pat));
        const day = [...days].filter((d) => d.tpl.lower).sort((x, y) => has(x) - has(y) || minutesOf(x) - minutesOf(y))[0] ?? days[0]!;
        const c = pickFor(hingeLow ? HINGE_SEC : LUNGE, day.used);
        if (!c) break;
        add(day, c.def, "secondary", "balance_fix", 2, c.favorite);
      } else break;
    }
  };
  repairBalance(true);
  // Major muscles at or above the minimum effective dose.
  for (let g = 0; g < 20; g++) {
    const { week } = credit();
    const low = [...MAJOR_MUSCLES].find((m) => !exclude.has(m) && week[m] < MIN_EFFECTIVE_SETS);
    if (!low) break;
    const up = allPicks()
      .filter((p) => p.def.primaryMuscles.includes(low) && p.role !== "primer" && p.role !== "power" && p.sets < 5)
      .sort((a, b) => a.sets - b.sets)[0];
    if (up) {
      up.sets++;
      continue;
    }
    const slot = [CORE, HAM, QUAD, GLUTE, DELT, REAR, PULL_H2, PUSH_H2].find((sl) => sl.muscles.includes(low));
    const day = [...days].sort((a, b) => minutesOf(a) - minutesOf(b))[0]!;
    const c = slot ? pickFor(slot, day.used) : null;
    if (!c || !slot) break;
    add(day, c.def, slot.role, `${slot.key}_floor`, 2, c.favorite);
  }

  // ── 4: time fit ──
  /**
   * Bring every muscle back under its band top × 1.2 per week and ~10 hard sets per session:
   * trim the pick that adds the most to it (accessories first, never a main lift below 3 sets),
   * dropping an accessory that would fall under 2 sets.
   */
  const trimExcess = () => {
    const tried = new Set<PickItem>();
    for (let g = 0; g < 120; g++) {
      const { week, perDay } = credit();
      const overWeek = (Object.keys(week) as MuscleGroup[]).filter((m) => !targets[m].excluded && week[m] > max(m) * 1.2 + 0.01);
      const overDay = days.map((_, i) => (Object.keys(week) as MuscleGroup[]).filter((m) => perDay[i]![m] > SESSION_SET_SOFT_CAP + 0.01));
      const m = overWeek.sort((a, b) => week[b] / max(b) - week[a] / max(a))[0];
      const dayIdx = m ? -1 : overDay.findIndex((x) => x.length > 0);
      const muscle = m ?? (dayIdx >= 0 ? overDay[dayIdx]![0] : undefined);
      if (!muscle) break;
      const pool = (dayIdx >= 0 ? days[dayIdx]!.picks : allPicks()).filter((p) => p.role !== "primer" && p.role !== "power" && !tried.has(p));
      const share = (p: PickItem) => (p.def.primaryMuscles.includes(muscle) ? 1 : p.def.secondaryMuscles.includes(muscle) ? 0.5 : 0);
      const cands = pool
        .filter((p) => share(p) > 0)
        .filter((p) => p.sets > (p.role === "main" ? 3 : 2) || p.role === "accessory" || p.role === "core" || p.role === "secondary")
        .sort((a, b) => share(b) - share(a) || roleRank(b.role) - roleRank(a.role) || b.sets - a.sets);
      const pick = cands[0];
      if (!pick) break;
      const day = days.find((d) => d.picks.includes(pick))!;
      const before = errorCount();
      if (pick.sets > (pick.role === "main" ? 3 : 2)) {
        pick.sets--;
        if (errorCount() > before) {
          pick.sets++;
          tried.add(pick);
        }
      } else {
        remove(day, pick);
        if (errorCount() > before) {
          day.picks.push(pick);
          day.used.add(pick.def.id);
          weekUses.set(pick.def.id, (weekUses.get(pick.def.id) ?? 0) + 1);
          tried.add(pick);
        }
      }
    }
    baseErrors = errorCount();
  };

  /**
   * Last line of defence: fix whatever the audit still calls an error, even at the cost of a few
   * minutes (the plan is then flagged minimum-dose for time).
   */
  function finalRepair(): void {
    const shortest = (pred: (d: DayState) => boolean = () => true) => [...days].filter(pred).sort((a, b) => minutesOf(a) - minutesOf(b))[0] ?? days[0]!;
    const addSlot = (slots: Slot[], pred?: (d: ExerciseDefinition) => boolean, dayPred?: (d: DayState) => boolean): boolean => {
      for (const day of [...days].filter(dayPred ?? (() => true)).sort((a, b) => minutesOf(a) - minutesOf(b))) {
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
    void shortest;
    for (let g = 0; g < 12; g++) {
      const audit = auditProgram(assemble(), { ...auditCtx, skipTime: true });
      const e = audit.errors[0];
      if (!e) return;
      let fixed = false;
      if (e.code === "below_floor") {
        const row = audit.volume.find((r) => r.status === "below_floor" && MAJOR_MUSCLES.has(r.muscle));
        if (row) {
          const up = allPicks().filter((p) => p.def.primaryMuscles.includes(row.muscle) && p.role !== "primer" && p.role !== "power" && p.sets < 5).sort((a, b) => a.sets - b.sets)[0];
          if (up) {
            up.sets++;
            fixed = true;
          } else {
            const slot = [CORE, HAM, QUAD, GLUTE, DELT, PUSH_V, REAR, PULL_H2, PUSH_H2, LUNGE].filter((sl) => sl.muscles.includes(row.muscle));
            fixed = addSlot(slot, (d) => d.primaryMuscles.includes(row.muscle));
          }
        }
      } else if (e.code === "bracing_core") fixed = addSlot([CORE, { ...CORE, key: "core_b", prefer: ["dead_bug", "plank", "side_plank", "bird_dog", "band_pallof_press", "plank_shoulder_tap", "bear_plank"] }], isBracingCore);
      else if (e.code === "carry") fixed = addSlot([CARRY]);
      else if (e.code === "power") fixed = addSlot([age >= 60 ? POWER_OLDER : POWER]);
      else if (e.code === "unilateral_lower") fixed = addSlot([LUNGE, { ...HINGE_SEC, key: "sl_hinge", prefer: ["single_leg_rdl", "b_stance_rdl", "single_leg_glute_bridge", "kb_single_leg_deadlift", "split_squat"] }], isUnilateralLower);
      else if (e.code === "pull_vs_push") {
        const up = adjustable("pull", true)[0];
        if (up) {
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
        trimExcess();
        fixed = auditProgram(assemble(), auditCtx).errors.length < audit.errors.length;
      }
      if (!fixed) return;
    }
  }

  const fitTime = () => {
    for (const day of days) {
      let guard = 0;
      while (minutesOf(day) > minutes * 1.1 && guard++ < 60) {
        const { week } = credit();
        const trimmable = day.picks
          .filter((p) => p.role === "accessory" || p.role === "core" || p.role === "secondary")
          .filter((p) => p.sets > 2 && p.def.primaryMuscles.every((m) => week[m] - 1 >= targets[m].min))
          .sort((a, b) => Math.max(...a.def.primaryMuscles.map((m) => WEIGHT[m])) - Math.max(...b.def.primaryMuscles.map((m) => WEIGHT[m])) || b.sets - a.sets);
        if (trimmable[0]) {
          const p = trimmable[0];
          if (tryChange(() => p.sets--, () => p.sets++)) continue;
        }
        const droppable = day.picks
          .filter((p) => p.role === "accessory" || p.role === "core")
          .sort((a, b) => Math.max(...a.def.primaryMuscles.map((m) => WEIGHT[m])) - Math.max(...b.def.primaryMuscles.map((m) => WEIGHT[m])) || b.order - a.order);
        let dropped = false;
        for (const p of droppable) {
          if (tryChange(() => remove(day, p), () => {
            day.picks.push(p);
            day.used.add(p.def.id);
            weekUses.set(p.def.id, (weekUses.get(p.def.id) ?? 0) + 1);
          })) {
            dropped = true;
            break;
          }
        }
        if (dropped) continue;
        const restable = day.picks.filter((p) => (p.role === "accessory" || p.role === "core") && p.restS > 45);
        if (restable.length > 0) {
          for (const p of restable) p.restS = Math.max(45, p.restS - 15);
          continue;
        }
        const secRest = day.picks.filter((p) => p.role === "secondary" && p.restS > 60);
        if (secRest.length > 0) {
          for (const p of secRest) p.restS = Math.max(60, p.restS - 30);
          continue;
        }
        const importance = (p: PickItem) => Math.max(...p.def.primaryMuscles.map((m) => WEIGHT[m])) + (p.role === "main" ? 2 : p.role === "secondary" ? 0.5 : 0);
        const anySets = day.picks
          .filter((p) => p.sets > (p.role === "main" ? 3 : p.role === "primer" ? 1 : 2))
          .sort((a, b) => importance(a) - importance(b) || b.sets - a.sets)[0];
        if (anySets && tryChange(() => anySets.sets--, () => anySets.sets++)) continue;
        const mainRest = day.picks.filter((p) => p.role === "main" && p.restS > 120);
        if (mainRest.length > 0) {
          for (const p of mainRest) p.restS = Math.max(120, p.restS - 30);
          continue;
        }
        break;
      }
    }

  };
  fitTime();

  // ── short days: add sets inside the bands, then fuller rests ──
  for (const day of days) {
    let guard = 0;
    const skip = new Set<PickItem>();
    /** A pull that can take one more set (back may run to 1.2× its band top to keep pull ≥ push). */
    const pullPartner = () => {
      const { week } = credit();
      return allPicks()
        .filter((x) => x.def.pattern === "pull" && x.role !== "primer" && x.sets < roleMax[x.role] && x.def.primaryMuscles.every((m) => week[m] + 1 <= max(m) * 1.2))
        .sort((a, b) => a.sets - b.sets)[0];
    };
    /** One more set of p keeps pull ≥ push and hinge within 30% of squat + lunge. */
    const keepsBalance = (p: PickItem) => {
      const ps = patternSets();
      if (p.def.pattern === "push") {
        return ps.pull >= ps.push + 1 || !!pullPartner();
      }
      const knee = p.def.pattern === "squat" || p.def.pattern === "lunge";
      if (knee || p.def.pattern === "hinge") {
        const k = ps.knee + (knee ? 1 : 0);
        const h = ps.hinge + (knee ? 0 : 1);
        return Math.abs(k - h) / Math.max(1, k, h) <= 0.3;
      }
      return true;
    };
    // Time left in the session goes to volume (sets inside the bands) before longer rests.
    while (minutesOf(day) < minutes && guard++ < 40) {
      const { week, perDay } = credit();
      const dayC = perDay[days.indexOf(day)]!;
      const cand = day.picks
        .filter((p) => p.role !== "primer" && p.role !== "power" && p.sets < roleMax[p.role])
        .filter(
          (p) =>
            p.def.primaryMuscles.every((m) => week[m] + 1 <= max(m) && dayC[m] + 1 <= SESSION_SET_SOFT_CAP) &&
            p.def.secondaryMuscles.every((m) => week[m] + 0.5 <= max(m) * 1.1),
        )
        .filter((p) => !skip.has(p) && keepsBalance(p))
        // Inside the ±10% window only muscles still below their target get more; a short day may fill to the band top.
        .filter((p) => minutesOf(day) < minutes * 0.9 || p.def.primaryMuscles.some((m) => week[m] + 0.5 <= target(m)))
        .sort((a, b) => {
          const def = (p: PickItem) => Math.max(...p.def.primaryMuscles.map((m) => (target(m) - week[m]) * WEIGHT[m]));
          return def(b) - def(a) || a.sets - b.sets;
        })[0];
      if (cand) {
        const ps = patternSets();
        const partner = cand.def.pattern === "push" && ps.pull < ps.push + 1 ? pullPartner() : undefined;
        const up = () => {
          cand.sets++;
          if (partner) partner.sets++;
        };
        const down = () => {
          cand.sets--;
          if (partner) partner.sets--;
        };
        if (tryChange(up, down)) {
          const partnerDay = partner ? days.find((d) => d.picks.includes(partner))! : day;
          if (minutesOf(day) > minutes * 1.08 || minutesOf(partnerDay) > minutes * 1.1) {
            down();
            skip.add(cand);
          }
          continue;
        }
        skip.add(cand);
        continue;
      }
      // A new slot that still has a deficit.
      let placed = false;
      for (const slot of day.slots) {
        const c = pickFor(slot, day.used);
        if (!c) continue;
        if (scoreCandidate(c.def, 2, week, dayC, c.favorite) <= 0.5) continue;
        if (c.def.primaryMuscles.some((m) => week[m] + 2 > max(m)) || c.def.secondaryMuscles.some((m) => week[m] + 1 > max(m) * 1.1)) continue;
        const p = add(day, c.def, slot.role, slot.key, 2, c.favorite);
        if (minutesOf(day) > minutes * 1.08 || errorCount() > baseErrors) remove(day, p);
        else {
          day.slots.splice(day.slots.indexOf(slot), 1);
          placed = true;
          break;
        }
      }
      if (placed) continue;
      if (minutesOf(day) >= minutes * 0.9) break;
      const restable = day.picks.filter((p) => p.restS < restCap[p.role] && p.role !== "primer").sort((a, b) => roleRank(a.role) - roleRank(b.role));
      if (restable.length === 0) break;
      for (const p of restable) p.restS = Math.min(restCap[p.role], p.restS + 15);
      if (minutesOf(day) > minutes * 1.1) {
        for (const p of restable) p.restS -= 15;
        break;
      }
    }
  }

  trimExcess();
  repairBalance(false);
  trimExcess();
  fitTime();
  finalRepair();

  // ── assemble ──
  const finalDays = days.map((d) => exercisesFor(d));
  const program = buildProgram(finalDays);
  const audit = auditProgram(program, { ...auditCtx, sessionMinutes: minutes });
  const dayMinutes = audit.dayMinutes.map((d) => d.minutes);
  const { week } = credit();
  // Core is left out: every compound trains it, so a low direct count is not a time problem.
  const belowBand = [...MAJOR_MUSCLES].some((m) => m !== "core" && !exclude.has(m) && week[m] < targets[m].min - 0.01);
  const overTime = dayMinutes.some((m) => m > minutes * 1.1);
  const underTime = dayMinutes.some((m) => m < minutes * 0.9);
  const timeBound = dayMinutes.some((m) => m >= minutes * 0.9);
  const minimumDose = overTime || (belowBand && timeBound);
  const shortDays = underTime && !overTime;
  const notes: string[] = [];
  if (minimumDose) notes.push(`${minutes}-minute sessions: this is a minimum-dose plan — enough to keep making progress, with some muscles below their ideal weekly volume.`);
  if (shortDays) notes.push(`Some days finish under ${minutes} minutes: more sets would push weekly volume past what you can recover from at your level.`);
  program.summary = [program.summary, ...notes].join(" ");
  return { program, audit, dayMinutes, minimumDose, shortDays, notes };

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
