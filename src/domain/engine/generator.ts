/**
 * Rule-based adaptive program generator (PRD §3.1 steps 1–3 and 5–7).
 *
 *  1. Split from days/week: 2 → Full Body A/B, 3 → Full Body A/B/C, 4 → Upper/Lower ×2,
 *     5 → Upper/Lower + Push/Pull/Legs, 6 → Push/Pull/Legs ×2.
 *  2–3. Each day is a list of movement slots in priority order. Each slot picks the first
 *     suitable exercise from a curated preference list (then any matching exercise), filtered
 *     by available equipment, difficulty ≤ experience and excluded muscles, avoiding repeats.
 *     Exercise count = session minutes ÷ 8. Focus muscles add an extra slot and +1 set.
 *     Longevity goals open every day with the McGill Big 3 and include a loaded carry.
 *  5. Sets by experience and role; fewer per session at 5–6 days/week.
 *  6. Rest by role and goal intensity; supersets get 60 s.
 *  7. Order: McGill primer → power → main compounds → secondary compounds → isolation →
 *     core → carry. Antagonist supersets pair accessories when enabled.
 *
 * Favourites dominate: a favourite that fits a slot (available, the slot's pattern and
 * muscles, not already in the session) always wins it — over the difficulty filter, staples
 * and the preference lists. Among fitting favourites the least used this week, then the least
 * recently trained, wins, so favourites share the work across the week. Avoided exercises
 * are never chosen.
 */
import { EXERCISES, difficultyRank, getExercise, isAvailable } from "../catalog/exercises";
import type {
  Equipment,
  ExerciseDefinition,
  ExperienceLevel,
  GymProfile,
  Id,
  MovementPattern,
  MuscleGroup,
  Preferences,
  Profile,
  Program,
  ProgramDay,
  ProgramExercise,
  Timestamp,
} from "../types";
import type { ExercisePreferences } from "../selectors/exercises";
import { goalRepRange } from "./weights";

/** Rationale on a ProgramExercise / WorkoutExercise chosen because the user favourited it. */
export const FAVORITE_RATIONALE = "Because it's a favourite";

type Role = "mcgill" | "power" | "main" | "secondary" | "accessory" | "core" | "carry";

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
  squatSecondary: ["front_squat", "goblet_squat", "leg_press", "hack_squat", "kb_goblet_squat", "box_squat", "split_squat", "bodyweight_squat"],
  hingeMain: ["trap_bar_deadlift", "deadlift", "rdl", "db_rdl", "kb_deadlift", "kettlebell_swing", "hip_thrust", "single_leg_glute_bridge"],
  hingeSecondary: ["rdl", "db_rdl", "single_leg_rdl", "hip_thrust", "kb_deadlift", "good_morning", "cable_pull_through", "band_pull_through", "single_leg_glute_bridge", "glute_bridge"],
  pushHorizMain: ["bench_press", "db_bench_press", "incline_db_press", "machine_chest_press", "db_floor_press", "push_up", "band_chest_press"],
  pushHorizSecondary: ["incline_db_press", "incline_bench", "db_bench_press", "machine_chest_press", "dip", "db_floor_press", "decline_push_up", "push_up", "band_chest_press"],
  pushVert: ["ohp", "db_ohp", "landmine_press", "half_kneeling_db_press", "machine_shoulder_press", "kb_press", "band_overhead_press", "pike_push_up"],
  pullHoriz: ["barbell_row", "chest_supported_row", "db_row", "cable_row", "machine_row", "db_bent_over_row", "kb_row", "inverted_row", "band_row", "doorway_row"],
  pullHorizSecondary: ["cable_row", "db_row", "chest_supported_row", "machine_row", "db_bent_over_row", "kb_row", "inverted_row", "band_row", "doorway_row"],
  pullVert: ["pullup", "chin_up", "lat_pulldown", "assisted_pullup", "band_lat_pulldown", "db_row", "db_bent_over_row", "doorway_row"],
  lunge: ["bulgarian_split_squat", "reverse_lunge", "walking_lunge", "step_up", "split_squat", "lateral_lunge", "cossack_squat"],
  hamIso: ["leg_curl", "nordic_curl", "slider_leg_curl", "single_leg_rdl", "single_leg_glute_bridge"],
  quadIso: ["leg_extension", "leg_press", "split_squat", "wall_sit"],
  glutes: ["hip_thrust", "single_leg_glute_bridge", "glute_bridge", "cable_pull_through", "hip_abduction", "monster_walk", "band_pull_through"],
  calves: ["calf_raise", "seated_calf_raise", "db_calf_raise", "single_leg_calf_raise"],
  shoulderIso: ["lateral_raise", "cable_lateral_raise", "band_lateral_raise"],
  rearDelt: ["face_pull", "rear_delt_fly", "band_face_pull", "band_pull_apart", "prone_y_raise"],
  biceps: ["db_curl", "hammer_curl", "barbell_curl", "cable_curl", "incline_db_curl", "band_curl", "towel_curl_iso"],
  triceps: ["tricep_pushdown", "overhead_tricep_ext", "skull_crusher", "db_kickback", "band_tricep_extension", "diamond_push_up", "bench_dip"],
  core: ["pallof_press", "band_pallof_press", "dead_bug", "hanging_knee_raise", "plank", "cable_woodchop", "plank_shoulder_tap", "hollow_hold", "side_plank"],
  carry: ["farmer_carry", "kb_farmer_carry", "trap_bar_carry", "suitcase_carry", "kb_rack_carry", "bear_crawl"],
  power: ["kettlebell_swing", "med_ball_slam", "jump_squat", "broad_jump", "kb_clean", "clap_push_up", "skater_jump"],
  traps: ["shrug", "db_shrug", "prone_y_raise"],
} as const satisfies Record<string, readonly Id[]>;

const s = (key: keyof typeof P, role: Role, patterns: MovementPattern[], muscles: MuscleGroup[]): Slot => ({
  key,
  role,
  patterns,
  muscles,
  prefer: [...P[key]],
});

const SQUAT_MAIN = s("squatMain", "main", ["squat"], ["quads", "glutes"]);
const SQUAT_SEC = s("squatSecondary", "secondary", ["squat", "lunge"], ["quads", "glutes"]);
const HINGE_MAIN = s("hingeMain", "main", ["hinge"], ["hamstrings", "glutes", "back"]);
const HINGE_SEC = s("hingeSecondary", "secondary", ["hinge"], ["hamstrings", "glutes"]);
const PUSH_H = s("pushHorizMain", "main", ["push"], ["chest"]);
const PUSH_H2 = s("pushHorizSecondary", "secondary", ["push"], ["chest"]);
const PUSH_V = s("pushVert", "secondary", ["push"], ["shoulders"]);
const PUSH_V_MAIN: Slot = { ...PUSH_V, role: "main" };
const PULL_H = s("pullHoriz", "main", ["pull"], ["back"]);
const PULL_H2 = s("pullHorizSecondary", "secondary", ["pull"], ["back"]);
const PULL_V = s("pullVert", "secondary", ["pull"], ["back"]);
const PULL_V_MAIN: Slot = { ...PULL_V, role: "main" };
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
const POWER = s("power", "power", ["power", "hinge"], ["glutes", "hamstrings", "quads", "chest", "core"]);
const TRAPS = s("traps", "accessory", ["isolation"], ["traps"]);

interface DayTemplate {
  label: string;
  slots: Slot[];
}

const FULL_A: DayTemplate = { label: "Full Body A", slots: [SQUAT_MAIN, PUSH_H, PULL_H, HINGE_SEC, CORE, LUNGE, REAR, BI, TRI, CALF, DELT] };
const FULL_B: DayTemplate = { label: "Full Body B", slots: [HINGE_MAIN, PUSH_V, PULL_V, LUNGE, CORE, PUSH_H2, HAM, DELT, BI, TRI, CALF] };
const FULL_C: DayTemplate = { label: "Full Body C", slots: [SQUAT_SEC, PUSH_H2, PULL_H2, GLUTE, POWER, CORE, DELT, TRI, BI, CALF, REAR] };
const UPPER_A: DayTemplate = { label: "Upper A", slots: [PUSH_H, PULL_H, PUSH_V, PULL_V, DELT, TRI, BI, REAR, CORE, TRAPS, PUSH_H2] };
const UPPER_B: DayTemplate = { label: "Upper B", slots: [PUSH_V_MAIN, PULL_V_MAIN, PUSH_H2, PULL_H2, REAR, BI, TRI, DELT, CORE, TRAPS, PUSH_H] };
const LOWER_A: DayTemplate = { label: "Lower A", slots: [SQUAT_MAIN, HINGE_SEC, LUNGE, HAM, CALF, CORE, GLUTE, QUAD, POWER, CARRY, HINGE_MAIN] };
const LOWER_B: DayTemplate = { label: "Lower B", slots: [HINGE_MAIN, SQUAT_SEC, GLUTE, LUNGE, QUAD, CALF, CORE, HAM, POWER, CARRY, SQUAT_MAIN] };
const PUSH: DayTemplate = { label: "Push", slots: [PUSH_H, PUSH_V, PUSH_H2, DELT, TRI, CORE, { ...TRI, key: "triceps2" }, { ...DELT, key: "delts2" }, POWER] };
const PULL: DayTemplate = { label: "Pull", slots: [PULL_H, PULL_V, PULL_H2, REAR, BI, TRAPS, { ...BI, key: "biceps2" }, CORE, CARRY] };
const LEGS: DayTemplate = { label: "Legs", slots: [SQUAT_MAIN, HINGE_SEC, QUAD, HAM, GLUTE, CALF, CORE, LUNGE, POWER, CARRY] };

export interface SplitPlan {
  name: string;
  days: DayTemplate[];
}

/** PRD §3.1 step 1. Three days uses full body so every muscle is trained ~2×/week. */
export function splitFor(daysPerWeek: number): SplitPlan {
  switch (daysPerWeek) {
    case 2:
      return { name: "Full Body", days: [FULL_A, FULL_B] };
    case 3:
      return { name: "Full Body", days: [FULL_A, FULL_B, FULL_C] };
    case 4:
      return { name: "Upper/Lower", days: [UPPER_A, LOWER_A, UPPER_B, LOWER_B] };
    case 5:
      return { name: "Upper/Lower + Push/Pull/Legs", days: [UPPER_A, LOWER_A, PUSH, PULL, LEGS] };
    default:
      if (daysPerWeek >= 6) {
        return {
          name: "Push/Pull/Legs",
          days: [PUSH, PULL, LEGS, { ...PUSH, label: "Push B" }, { ...PULL, label: "Pull B" }, { ...LEGS, label: "Legs B" }],
        };
      }
      return { name: "Full Body", days: [FULL_A] };
  }
}

/** PRD §3.1 step 3: ~8 minutes per exercise. */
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

interface Pick {
  def: ExerciseDefinition;
  role: Role;
  focus: boolean;
  favorite: boolean;
}

const REGION_ORDER: MuscleGroup[] = ["quads", "glutes", "hamstrings", "back", "chest", "shoulders", "traps", "triceps", "biceps", "forearms", "calves", "core"];

function roleRank(r: Role): number {
  return ["mcgill", "power", "main", "secondary", "accessory", "core", "carry"].indexOf(r);
}

function largestMuscleRank(def: ExerciseDefinition): number {
  return Math.min(...def.primaryMuscles.map((m) => REGION_ORDER.indexOf(m)));
}

export function generateProgram(
  profile: Pick_<Profile, "experience" | "goal">,
  preferences: Pick_<Preferences, "daysPerWeek" | "sessionMinutes" | "enableSupersets" | "focusMuscles" | "excludeMuscles" | "updatedAt">,
  gym: GymProfile | readonly Equipment[],
  opts: GenerateOptions = {},
): Program {
  const equipment: readonly Equipment[] = Array.isArray(gym) ? gym : (gym as GymProfile).equipment;
  const now = opts.now ?? preferences.updatedAt;
  const id = opts.id ?? "adaptive";
  const exp = profile.experience;
  const goal = profile.goal;
  const longevity = goal === "longevity";
  const exclude = new Set(preferences.excludeMuscles);
  const focus = preferences.focusMuscles.filter((m) => !exclude.has(m)).slice(0, 2);
  const split = splitFor(preferences.daysPerWeek);
  const weekUses = new Map<Id, number>();
  const avoid = new Set(opts.exercisePrefs?.avoid ?? []);
  const favorites = (opts.exercisePrefs?.favorites ?? [])
    .filter((fid) => !avoid.has(fid))
    .map((fid) => getExercise(fid))
    .filter((d): d is ExerciseDefinition => !!d);
  const lastUsed = opts.exercisePrefs?.lastUsed;

  const usable = (def: ExerciseDefinition, maxRank: number) =>
    !avoid.has(def.id) &&
    isAvailable(def, equipment) &&
    difficultyRank(def.difficulty) <= maxRank &&
    !def.primaryMuscles.some((m) => exclude.has(m));

  const fits = (def: ExerciseDefinition, slot: Slot) =>
    slot.patterns.includes(def.pattern) && def.primaryMuscles.some((m) => slot.muscles.includes(m));

  /** The favourite that should win this slot, if any (difficulty is deliberately not checked). */
  function favoriteFor(slot: Slot, usedToday: Set<Id>): ExerciseDefinition | null {
    const ok = favorites.filter((d) => fits(d, slot) && usable(d, 2) && !usedToday.has(d.id));
    ok.sort(
      (a, b) =>
        (weekUses.get(a.id) ?? 0) - (weekUses.get(b.id) ?? 0) ||
        (lastUsed?.get(a.id) ?? -1) - (lastUsed?.get(b.id) ?? -1) ||
        favorites.indexOf(a) - favorites.indexOf(b),
    );
    return ok[0] ?? null;
  }

  function choose(slot: Slot, usedToday: Set<Id>): ExerciseDefinition | null {
    const fallback = EXERCISES.filter(
      (e) => slot.patterns.includes(e.pattern) && e.primaryMuscles.some((m) => slot.muscles.includes(m)),
    ).sort((a, b) => Number(b.compound) - Number(a.compound) || a.name.localeCompare(b.name));
    const ordered = [
      ...slot.prefer.map((pid) => getExercise(pid)).filter((d): d is ExerciseDefinition => !!d),
      ...fallback,
    ];
    const seen = new Set<Id>();
    const candidates = ordered.filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true)));
    for (const maxRank of [difficultyRank(exp), 2]) {
      const ok = candidates.filter((d) => usable(d, maxRank) && !usedToday.has(d.id));
      if (ok.length === 0) continue;
      if (slot.role === "main") return ok[0] ?? null;
      return ok.find((d) => !weekUses.has(d.id)) ?? ok[0] ?? null;
    }
    return null;
  }

  const count = exerciseCountFor(preferences.sessionMinutes);
  const days: ProgramDay[] = split.days.map((tpl, dayIndex) => {
    const usedToday = new Set<Id>();
    const picks: Pick[] = [];
    let budget = count;

    // Longevity primer: McGill Big 3 (counts as one slot — it is short).
    if (longevity) {
      const mcgill = MCGILL_IDS.map((mid) => getExercise(mid)).filter(
        (d): d is ExerciseDefinition => !!d && !avoid.has(d.id) && !d.primaryMuscles.some((m) => exclude.has(m)),
      );
      for (const d of mcgill) {
        picks.push({ def: d, role: "mcgill", focus: false, favorite: favorites.includes(d) });
        usedToday.add(d.id);
      }
      if (mcgill.length > 0) budget -= 1;
    }

    // Slot list for this day: template order, with focus slots and (longevity) a carry promoted.
    const slots: Array<{ slot: Slot; focus: boolean }> = tpl.slots.map((slot) => ({ slot, focus: false }));
    const mains = slots.filter((x) => x.slot.role === "main").length;
    let insertAt = Math.max(2, mains);
    for (const m of focus) {
      const fits = tpl.slots.some((sl) => sl.muscles.includes(m));
      if (!fits && split.days.some((d) => d.slots.some((sl) => sl.muscles.includes(m)))) continue;
      const pattern: MovementPattern[] = m === "core" ? ["core"] : ["isolation", "push", "pull", "squat", "hinge", "lunge", "carry"];
      slots.splice(insertAt++, 0, {
        slot: { key: `focus_${m}`, role: m === "core" ? "core" : "accessory", patterns: pattern, muscles: [m], prefer: [] },
        focus: true,
      });
    }
    if (longevity) {
      const carryIdx = slots.findIndex((x) => x.slot.role === "carry");
      const carry = carryIdx >= 0 ? slots.splice(carryIdx, 1)[0]! : { slot: CARRY, focus: false };
      // Every day for full-body splits; at least lower/pull/legs days otherwise.
      const wantsCarry = split.days.length <= 3 || /Lower|Pull|Legs/.test(tpl.label) || dayIndex === split.days.length - 1;
      if (wantsCarry) slots.splice(Math.min(slots.length, Math.max(3, mains)), 0, carry);
    }

    for (const { slot, focus: isFocus } of slots) {
      if (budget <= 0) break;
      if (slot.muscles.every((m) => exclude.has(m))) continue;
      const fav = favoriteFor(slot, usedToday);
      const def = fav ?? choose(slot, usedToday);
      if (!def) continue;
      picks.push({
        def,
        role: slot.role,
        focus: isFocus || def.primaryMuscles.some((m) => focus.includes(m)),
        favorite: fav !== null,
      });
      usedToday.add(def.id);
      budget -= 1;
    }

    // Never empty.
    if (picks.length === 0) {
      const safe = ["plank", "push_up", "bodyweight_squat", "glute_bridge", "dead_bug"]
        .map((sid) => getExercise(sid))
        .find((d) => d && !avoid.has(d.id) && !d.primaryMuscles.some((m) => exclude.has(m)));
      picks.push({ def: safe ?? getExercise("plank")!, role: "core", focus: false, favorite: false });
    }
    for (const p of picks) weekUses.set(p.def.id, (weekUses.get(p.def.id) ?? 0) + 1);

    // Step 7 ordering.
    picks.sort((a, b) => roleRank(a.role) - roleRank(b.role) || largestMuscleRank(a.def) - largestMuscleRank(b.def));
    // Keep the McGill sequence in its canonical order.
    const mcgillPicks = picks.filter((p) => p.role === "mcgill").sort((a, b) => MCGILL_IDS.indexOf(a.def.id as never) - MCGILL_IDS.indexOf(b.def.id as never));
    const rest = picks.filter((p) => p.role !== "mcgill");
    const ordered = [...mcgillPicks, ...rest];

    const exercises = ordered.map((p) => prescribe(p, exp, goal, preferences.daysPerWeek));
    if (preferences.enableSupersets) applySupersets(exercises);

    const focusMuscles: MuscleGroup[] = [];
    for (const p of ordered) {
      if (p.role === "mcgill") continue;
      for (const m of p.def.primaryMuscles) if (!focusMuscles.includes(m)) focusMuscles.push(m);
    }
    return {
      id: `${id}:d${dayIndex + 1}`,
      label: tpl.label,
      focus: (focusMuscles.length > 0 ? focusMuscles : (["core"] as MuscleGroup[])).slice(0, 5),
      exercises: groupSupersets(exercises),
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
    name: `${split.name} · ${preferences.daysPerWeek} days`,
    summary: `A ${preferences.daysPerWeek}-day ${split.name.toLowerCase()} plan for ${goalText[goal]}, ${preferences.sessionMinutes}-minute sessions, built for your equipment.`,
    description:
      "Generated by Credo's training engine from your goal, experience, schedule and equipment. Loads progress from what you log; accessories rotate every few weeks; a lighter deload week follows each block.",
    source: "adaptive",
    libraryId: null,
    goal,
    difficulty: exp,
    daysPerWeek: preferences.daysPerWeek,
    days,
    progression: exp === "beginner" ? "linear" : exp === "intermediate" ? "double" : "undulating",
    blockWeeks: exp === "beginner" ? 6 : exp === "intermediate" ? 5 : 4,
  };
}

// Local alias so the exported signature reads naturally (`Pick` is taken by the pick type above).
type Pick_<T, K extends keyof T> = { [P in K]: T[P] };

/** Steps 5–6: sets, reps and rest for one pick. */
function prescribe(p: Pick, exp: ExperienceLevel, goal: Profile["goal"], daysPerWeek: number): ProgramExercise {
  const def = p.def;
  const highFrequency = daysPerWeek >= 5 ? 1 : 0;
  let sets: number;
  let restS: number;
  let { repMin, repMax } = goalRepRange(goal, def);
  switch (p.role) {
    case "mcgill":
      sets = exp === "beginner" ? 3 : 2;
      restS = 20;
      repMin = def.id === "mcgill_curlup" ? 6 : def.id === "bird_dog" ? 8 : 20;
      repMax = repMin;
      break;
    case "main":
      sets = Math.max(3, { beginner: 3, intermediate: 4, advanced: 5 }[exp] - highFrequency);
      restS = goal === "increase_strength" ? (exp === "advanced" ? 240 : 180) : 150;
      break;
    case "secondary":
      sets = Math.max(3, { beginner: 3, intermediate: 3, advanced: 4 }[exp] - highFrequency);
      restS = def.compound ? 120 : 90;
      if (goal === "increase_strength" && def.tracking === "weight_reps") {
        repMin = 5;
        repMax = 8;
      }
      break;
    case "power":
      sets = 3;
      restS = 90;
      break;
    case "core":
      sets = exp === "beginner" ? 2 : 3;
      restS = 45;
      break;
    case "carry":
      sets = 3;
      restS = 90;
      break;
    default:
      sets = { beginner: 2, intermediate: 3, advanced: 3 }[exp];
      restS = def.compound ? 90 : 75;
  }
  if (p.focus && p.role !== "mcgill") sets += 1;
  const pe: ProgramExercise = { exerciseId: def.id, sets, repMin, repMax, restS };
  if (p.role === "mcgill") pe.notes = "McGill Big 3 — spine-sparing core primer";
  else if (p.focus) pe.notes = "Focus muscle — extra volume";
  if (p.favorite) pe.rationale = FAVORITE_RATIONALE;
  return pe;
}

function antagonistKey(def: ExerciseDefinition): "push" | "pull" | "biceps" | "triceps" | null {
  if (def.pattern === "isolation" && def.primaryMuscles.includes("biceps")) return "biceps";
  if (def.primaryMuscles.includes("triceps") && (def.pattern === "isolation" || def.pattern === "push") && !def.primaryMuscles.includes("chest"))
    return "triceps";
  if (def.pattern === "push") return "push";
  if (def.pattern === "pull") return "pull";
  return null;
}

/** Pair antagonists among non-main work (never squats/hinges), set counts within one. */
function applySupersets(exercises: ProgramExercise[]): void {
  const pairs: Array<["push", "pull"] | ["biceps", "triceps"]> = [
    ["push", "pull"],
    ["biceps", "triceps"],
    ["push", "pull"],
  ];
  const taken = new Set<number>();
  let label = 0;
  const firstMainEnd = (() => {
    // Skip the first two compounds (warm-up anchored main lifts).
    let compounds = 0;
    for (let i = 0; i < exercises.length; i++) {
      const d = getExercise(exercises[i]!.exerciseId);
      if (d?.compound && d.pattern !== "core") compounds++;
      if (compounds >= 2) return i + 1;
    }
    return exercises.length;
  })();
  for (const [a, b] of pairs) {
    let ia = -1;
    let ib = -1;
    for (let i = firstMainEnd; i < exercises.length; i++) {
      if (taken.has(i)) continue;
      const d = getExercise(exercises[i]!.exerciseId);
      if (!d || d.pattern === "squat" || d.pattern === "hinge") continue;
      const k = antagonistKey(d);
      if (k === a && ia < 0) ia = i;
      else if (k === b && ib < 0) ib = i;
    }
    if (ia < 0 || ib < 0) continue;
    const ea = exercises[ia]!;
    const eb = exercises[ib]!;
    if (Math.abs(ea.sets - eb.sets) > 1) continue;
    const g = String.fromCharCode(65 + label++);
    ea.supersetGroup = g;
    eb.supersetGroup = g;
    ea.restS = 60;
    eb.restS = 60;
    taken.add(ia);
    taken.add(ib);
  }
}

/** Make superset members adjacent, keeping the position of the first member. */
function groupSupersets(exercises: ProgramExercise[]): ProgramExercise[] {
  const out: ProgramExercise[] = [];
  const placed = new Set<ProgramExercise>();
  for (const e of exercises) {
    if (placed.has(e)) continue;
    out.push(e);
    placed.add(e);
    if (e.supersetGroup) {
      for (const f of exercises) {
        if (!placed.has(f) && f.supersetGroup === e.supersetGroup) {
          out.push(f);
          placed.add(f);
        }
      }
    }
  }
  return out;
}
