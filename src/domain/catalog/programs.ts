/**
 * Library programs (PROGRAMMING.md §3.8): rebuilt from the iOS library so each passes the plan
 * audit, with roles and progression modes on every exercise and honest descriptions.
 *
 * Conventions shared with the rest of the engine:
 *  - `days` is the ordered cycle performed through a week, and `days.length === daysPerWeek`.
 *  - Rep targets follow the exercise's tracking mode: seconds for holds, metres for carries.
 *  - Every program deloads after six training weeks (`blockWeeks: 6`, owner rule).
 *
 * Names: programs that were named after people or commercial products now have descriptive
 * names (Credo should not imply endorsements it does not have). Template ids are unchanged, so
 * existing references (`Program.libraryId`, onboarding choices) still resolve; `PROGRAM_ALIASES`
 * maps any retired id to its current one.
 */
import { getExercise } from "./exercises";
import { METCON_GROUP } from "../engine/metcon";
import { emphasisForGoal, progressionModeFor } from "../engine/roles";
import type { ExerciseRole, ExperienceLevel, Id, Program, ProgramDay, ProgramExercise, SyncMeta, Timestamp, TrainingGoal } from "../types";

export type ProgramTemplate = Omit<Program, keyof SyncMeta | "libraryId" | "source"> & { id: Id };

type Row = [id: Id, role: ExerciseRole, sets: number, repMin: number, repMax: number, restS: number, notes?: string, opts?: Partial<ProgramExercise>];

function dayFor(goal: TrainingGoal, level: ExperienceLevel) {
  return (id: Id, label: string, focus: ProgramDay["focus"], rows: Row[]): ProgramDay => ({
    id,
    label,
    focus,
    exercises: rows.map(([exerciseId, role, sets, repMin, repMax, restS, notes, opts]) => {
      const def = getExercise(exerciseId);
      const pe: ProgramExercise = {
        exerciseId,
        sets,
        repMin,
        repMax,
        restS,
        role,
        progression: def ? progressionModeFor(def, role, level, emphasisForGoal(goal)) : "double",
      };
      if (notes) pe.notes = notes;
      return { ...pe, ...opts };
    }),
  });
}

const mcgill = (sets: number, rest = 20, prefix = "McGill Big 3"): Row[] => [
  ["bird_dog", "primer", sets, 8, 8, rest, `${prefix} — hold 5 s each rep`],
  ["mcgill_curlup", "primer", sets, 6, 6, rest, `${prefix} — hold 8–10 s each rep`],
  ["side_plank", "primer", sets, 20, 20, rest, `${prefix} — 20 s per side`],
];

// ───────────────────────────── Longevity Foundations, 3 days ─────────────────────────────

const lf = dayFor("longevity", "beginner");
const longevityFoundations: ProgramTemplate = {
  id: "longevity_foundations_3day",
  name: "Longevity Foundations, 3 days",
  summary: "Squat, hinge, push, pull and carry three times a week, with a spine-sparing core primer and a power movement — a first strength program for the long run.",
  description:
    "Three full-body sessions built on the five fundamental movement patterns. Every session opens with the McGill Big 3 (bird dog, curl-up, side plank) to brace the spine, trains a squat or hinge, a press and a row, and finishes with a loaded carry for grip and trunk strength. One session adds a light, explosive medicine-ball slam to keep the fast-twitch fibres that fade first with age. Loads use simple linear progression on the main lifts and double progression elsewhere, every working set stops with 1–2 reps in reserve, and a lighter deload week follows every six training weeks. Weekly volume sits inside the beginner band for every major muscle (about 6–10 hard sets).",
  goal: "longevity",
  difficulty: "beginner",
  daysPerWeek: 3,
  progression: "linear",
  blockWeeks: 6,
  days: [
    lf("lf_day_a", "Squat & Push", ["quads", "glutes", "chest", "back"], [
      ...mcgill(2),
      ["goblet_squat", "main", 3, 8, 12, 90, "Sit between your knees, chest tall"],
      ["db_bench_press", "main", 3, 8, 12, 90],
      ["cable_row", "secondary", 3, 10, 12, 75, "Pull balance for every push"],
      ["b_stance_rdl", "secondary", 2, 8, 12, 75],
      ["farmer_carry", "carry", 2, 40, 40, 90, "40 m walks — work toward ½ bodyweight per hand"],
    ]),
    lf("lf_day_b", "Hinge & Pull", ["hamstrings", "glutes", "back", "shoulders"], [
      ...mcgill(2),
      ["trap_bar_deadlift", "main", 3, 5, 8, 150, "The foundational hinge — neutral spine, push the floor away"],
      ["lat_pulldown", "main", 3, 8, 12, 90],
      ["db_ohp", "secondary", 3, 8, 10, 90, "Push balance"],
      ["reverse_lunge", "secondary", 2, 8, 10, 75, "Single-leg strength for balance and fall prevention"],
      ["pallof_press", "core", 2, 12, 12, 45, "Anti-rotation"],
      ["farmer_carry", "carry", 2, 40, 40, 90, "40 m walks"],
    ]),
    lf("lf_day_c", "Full Body & Power", ["quads", "chest", "back", "core"], [
      ...mcgill(2),
      ["med_ball_slam", "power", 3, 8, 10, 60, "Explosive and light — stop well before the reps slow"],
      ["leg_press", "main", 3, 10, 12, 90],
      ["incline_db_press", "main", 3, 10, 12, 90],
      ["chest_supported_row", "secondary", 3, 10, 12, 75],
      ["leg_curl", "accessory", 2, 10, 12, 60],
      ["farmer_carry", "carry", 2, 40, 40, 90, "40 m walks"],
    ]),
  ],
};

// ───────────────────────────── Longevity Strength, 4 days ─────────────────────────────

const ls = dayFor("longevity", "intermediate");
const longevityStrength: ProgramTemplate = {
  id: "attia_strength_4day",
  name: "Longevity Strength, 4 days",
  summary: "An upper/lower split for long-term strength: stability primer, heavy compound lifts, single-leg work and loaded carries.",
  description:
    "Two strength days and two hypertrophy days a week. Each session starts with the McGill Big 3; the strength days build a heavy top set on the bench press, row and trap-bar deadlift with back-off sets at 90%, the hypertrophy days use moderate loads for 8–12 reps. Single-leg squats, a weekly kettlebell swing session for power, grip work (dead hangs, carries) and anti-rotation core cover the capacities that matter most later in life. Every working set stops with 1–2 reps in reserve; a deload follows every six training weeks. Weekly volume sits in the intermediate band (about 8–12 hard sets per major muscle).",
  goal: "longevity",
  difficulty: "intermediate",
  daysPerWeek: 4,
  progression: "undulating",
  blockWeeks: 6,
  days: [
    ls("attia_upper_a", "Upper Strength", ["chest", "back", "shoulders", "core"], [
      ...mcgill(2, 20, "Stability primer"),
      ["dead_hang", "accessory", 2, 30, 30, 30, "Grip — work toward 2 minutes"],
      ["bench_press", "main", 4, 5, 8, 150, "Top set, then back-offs at 90%"],
      ["barbell_row", "main", 3, 6, 8, 150],
      ["db_ohp", "secondary", 3, 8, 10, 90],
      ["face_pull", "accessory", 2, 12, 15, 60, "Shoulder health — rotate out at the top"],
      ["farmer_carry", "carry", 2, 40, 40, 90, "40 m walks — work toward ½ bodyweight per hand"],
    ]),
    ls("attia_lower_a", "Lower Strength", ["quads", "glutes", "hamstrings", "core"], [
      ...mcgill(2, 20, "Stability primer"),
      ["kettlebell_swing", "power", 3, 10, 10, 60, "Explosive hip drive, crisp reps"],
      ["trap_bar_deadlift", "main", 4, 5, 8, 180, "Top set, then back-offs at 90%"],
      ["goblet_squat", "secondary", 2, 8, 10, 90],
      ["bulgarian_split_squat", "secondary", 2, 8, 10, 90, "Single-leg strength for balance and fall prevention"],
      ["pallof_press", "core", 2, 12, 12, 45, "Anti-rotation"],
      ["farmer_carry", "carry", 2, 40, 40, 90, "40 m walks"],
    ]),
    ls("attia_upper_b", "Upper Hypertrophy", ["chest", "back", "shoulders", "biceps", "triceps"], [
      ...mcgill(2, 20, "Stability primer"),
      ["incline_bench", "main", 3, 8, 12, 90],
      ["pullup", "main", 3, 6, 10, 120, "Use the ladder: assisted until you own 6 clean reps"],
      ["ohp", "secondary", 3, 8, 10, 90],
      ["cable_row", "secondary", 2, 10, 12, 90],
      ["barbell_curl", "accessory", 2, 10, 12, 60, undefined, { supersetGroup: "ss_attia_ub1" }],
      ["tricep_pushdown", "accessory", 2, 10, 12, 60, undefined, { supersetGroup: "ss_attia_ub1" }],
    ]),
    ls("attia_lower_b", "Lower Hypertrophy", ["quads", "glutes", "hamstrings", "core"], [
      ...mcgill(2, 20, "Stability primer"),
      ["back_squat", "main", 4, 6, 10, 150],
      ["rdl", "secondary", 3, 8, 10, 120],
      ["walking_lunge", "secondary", 2, 10, 12, 90, "Per side — single-leg balance"],
      ["leg_curl", "accessory", 2, 10, 12, 60],
      ["hanging_knee_raise", "core", 2, 10, 15, 60],
    ]),
  ],
};

// ───────────────────────────── Muscle & Power, 5 days ─────────────────────────────

const mp = dayFor("build_muscle", "intermediate");
const musclePower: ProgramTemplate = {
  id: "huberman_weekly_5day",
  name: "Muscle & Power, 5 days",
  summary: "Legs, torso, power, arms and a cardio day: a five-day week for muscle with explosive work and room for conditioning.",
  description:
    "Three resistance days (legs, torso, arms and shoulders) build muscle in the 6–15 rep range; a power day trains kettlebell swings and medicine-ball slams with single-leg work; the fifth day is for Zone 2 or interval cardio, logged in the Cardio tab, with an optional wall sit. Main lifts use double progression, accessories go to 1 rep in reserve, compounds to 1–2, and a deload follows every six training weeks. Weekly volume sits in the intermediate hypertrophy band (about 12–18 hard sets per major muscle).",
  goal: "build_muscle",
  difficulty: "intermediate",
  daysPerWeek: 5,
  progression: "double",
  blockWeeks: 6,
  days: [
    mp("hub_legs", "Legs", ["quads", "glutes", "hamstrings", "calves"], [
      ["back_squat", "main", 4, 6, 10, 150],
      ["rdl", "secondary", 3, 8, 10, 120],
      ["leg_press", "secondary", 3, 10, 12, 120],
      ["leg_curl", "accessory", 3, 10, 12, 60],
      ["calf_raise", "accessory", 4, 12, 15, 60],
    ]),
    mp("hub_torso", "Torso Push & Pull", ["chest", "back", "shoulders"], [
      ["bench_press", "main", 4, 6, 10, 150],
      ["barbell_row", "main", 4, 6, 10, 120],
      ["incline_db_press", "secondary", 3, 8, 12, 90],
      ["pullup", "secondary", 4, 6, 10, 120],
      ["face_pull", "accessory", 3, 12, 15, 60, "Shoulder health"],
      ["lateral_raise", "accessory", 3, 12, 15, 60],
    ]),
    mp("hub_power", "Power & Single-Leg", ["glutes", "hamstrings", "quads", "core"], [
      ["kettlebell_swing", "power", 5, 10, 10, 75, "Explosive hip drive — power preservation"],
      ["med_ball_slam", "power", 3, 8, 10, 60, "Full-body power"],
      ["bulgarian_split_squat", "secondary", 3, 8, 12, 90],
      ["hip_thrust", "secondary", 3, 8, 12, 90],
      ["pallof_press", "core", 3, 12, 12, 45, "Anti-rotation core"],
      ["farmer_carry", "carry", 2, 40, 40, 90, "40 m walks"],
    ]),
    mp("hub_arms", "Arms & Shoulders", ["biceps", "triceps", "shoulders", "back"], [
      ["db_ohp", "main", 3, 8, 12, 90],
      ["dip", "secondary", 3, 8, 12, 90, "Use the assisted machine or bench dips until bodyweight dips are solid"],
      ["chest_supported_row", "secondary", 3, 10, 12, 90],
      ["barbell_curl", "accessory", 3, 10, 12, 60, undefined, { supersetGroup: "ss_hub_arms1" }],
      ["tricep_pushdown", "accessory", 3, 10, 12, 60, undefined, { supersetGroup: "ss_hub_arms1" }],
      ["hammer_curl", "accessory", 3, 10, 12, 60, undefined, { supersetGroup: "ss_hub_arms2" }],
      ["overhead_tricep_ext", "accessory", 3, 10, 12, 60, undefined, { supersetGroup: "ss_hub_arms2" }],
      ["lateral_raise", "accessory", 2, 12, 15, 60],
    ]),
    mp("hub_cardio", "Cardio Day", ["quads"], [
      [
        "wall_sit",
        "accessory",
        2,
        45,
        60,
        60,
        "Optional isometric. Log Zone 2 cardio (30–60 min) or 4 × 4 min intervals in the Cardio tab.",
        { optional: true },
      ],
    ]),
  ],
};

// ───────────────────────────── Novice Barbell Strength, 3 days ─────────────────────────────

const nb = dayFor("increase_strength", "beginner");
const nbA = (id: Id): ProgramDay =>
  nb(id, "Workout A", ["quads", "shoulders", "back", "glutes"], [
    ["back_squat", "main", 3, 5, 5, 180, "Add one increment every session you get all 5s"],
    ["ohp", "main", 3, 5, 5, 150, "Add one increment every session you get all 5s"],
    ["deadlift", "main", 2, 5, 5, 180, "Two sets of 5"],
    ["chin_up", "secondary", 2, 5, 8, 120, "Pulling balance; use the ladder if needed"],
  ]);

const noviceStrength: ProgramTemplate = {
  id: "starting_strength_3day",
  name: "Novice Barbell Strength, 3 days",
  summary: "A classic novice linear progression: squat every session, alternate presses, add weight every workout you complete.",
  description:
    "Two alternating workouts (A·B·A one week, the same order the next) built on the squat, press, bench press and deadlift, the lifts that let a new lifter add weight session after session. Chin-ups, rows and face pulls keep pulling at least equal to pressing, and Romanian deadlifts balance the squat volume. Main lifts progress linearly: hit every 5 and the bar goes up one increment; miss twice and repeat; a third miss resets 10%. Sets stop with 1–2 reps in reserve rather than grinding, and a deload follows every six training weeks. Volume is modest by design (about 6–10 hard sets per muscle) so recovery goes into the heavy lifts.",
  goal: "increase_strength",
  difficulty: "beginner",
  daysPerWeek: 3,
  progression: "linear",
  blockWeeks: 6,
  days: [
    nbA("ss_workout_a"),
    nb("ss_workout_b", "Workout B", ["quads", "chest", "back", "hamstrings"], [
      ["back_squat", "main", 3, 5, 5, 180, "Add one increment every session you get all 5s"],
      ["bench_press", "main", 4, 5, 5, 150, "Add one increment every session you get all 5s"],
      ["barbell_row", "secondary", 3, 6, 8, 120],
      ["rdl", "secondary", 2, 6, 8, 120],
      ["face_pull", "accessory", 3, 12, 15, 60],
    ]),
    nbA("ss_workout_a2"),
  ],
};

// ───────────────────────────── Kettlebell Swings & Get-Ups, 6 days ─────────────────────────────

const kb = dayFor("longevity", "beginner");
const kbFull = (id: Id, carry: boolean): ProgramDay =>
  kb(id, "Swings & Get-Ups", ["glutes", "hamstrings", "core", "shoulders"], [
    ["bird_dog", "primer", 2, 5, 5, 15, "Quick spinal primer"],
    ["kettlebell_swing", "power", 10, 10, 10, 30, "10 × 10 one-arm swings; aim for all 100 in about 5 minutes"],
    ["turkish_getup", "power", 5, 1, 1, 60, "One per side per set, smooth and unhurried — strength practice, not a grind"],
    ["goblet_squat", "main", 2, 5, 8, 60, "Prying goblet squat"],
    ["push_up", "secondary", 2, 8, 15, 60],
    ["kb_row", "secondary", 3, 8, 12, 60],
    ...(carry ? ([["kb_farmer_carry", "carry", 2, 40, 40, 60]] as Row[]) : []),
  ]);
const kbEasy = (id: Id): ProgramDay =>
  kb(id, "Easy Practice", ["glutes", "hamstrings", "core", "shoulders"], [
    ["bird_dog", "primer", 2, 5, 5, 15, "Quick spinal primer"],
    ["kettlebell_swing", "power", 6, 10, 10, 45, "Easy day: a lighter bell or fewer sets — leave fresher than you started"],
    ["turkish_getup", "power", 3, 1, 1, 60, "Easy day: one per side per set"],
    ["kb_single_leg_deadlift", "secondary", 2, 8, 10, 60],
    ["kb_press", "secondary", 2, 5, 8, 60],
    ["kb_row", "secondary", 2, 8, 12, 60],
  ]);

const kettlebellPractice: ProgramTemplate = {
  id: "simple_sinister_6day",
  name: "Kettlebell Swings & Get-Ups, 6 days",
  summary: "Daily kettlebell practice: 100 swings and get-ups, alternating full and easy days, with pushing, rowing and single-leg work to round it out.",
  description:
    "A minimalist kettlebell routine in the spirit of daily strength practice. Full days are ten sets of ten one-arm swings and five get-ups per side, then goblet squats, push-ups, rows and a carry; easy days use fewer swings and add single-leg deadlifts and presses. Swings and get-ups are practised explosively and well short of fatigue, so they are counted as power rather than as hard sets; the supporting lifts carry the weekly volume (inside the beginner band for every major muscle). Strength work stops with 1–2 reps in reserve, and a deload follows every six training weeks.",
  goal: "longevity",
  difficulty: "beginner",
  daysPerWeek: 6,
  progression: "linear",
  blockWeeks: 6,
  days: [kbFull("sns_day1", true), kbEasy("sns_day2"), kbFull("sns_day3", false), kbEasy("sns_day4"), kbFull("sns_day5", true), kbEasy("sns_day6")],
};

// ───────────────────────────── Barbell Strength, 4 days ─────────────────────────────

const bs = dayFor("increase_strength", "advanced");
const barbellStrength: ProgramTemplate = {
  id: "strength_4day",
  name: "Barbell Strength, 4 days",
  summary: "One heavy main lift a day — squat, bench, deadlift, press — with a top set, back-offs and targeted accessories.",
  description:
    "For experienced lifters with solid technique. Each day is built around one main barbell lift worked as a top set of 3–5 at 1–2 reps in reserve with back-off sets at 90%, followed by supplemental lifts and accessories that keep pulling ahead of pressing and hinging close to squatting. Rest is long on the main lifts, a deload follows every six training weeks, and weekly volume sits in the advanced strength band (about 10–16 hard sets per major muscle).",
  goal: "increase_strength",
  difficulty: "advanced",
  daysPerWeek: 4,
  progression: "undulating",
  blockWeeks: 6,
  days: [
    bs("str_squat", "Squat Day", ["quads", "glutes", "core"], [
      ["back_squat", "main", 5, 3, 5, 240, "Top set, then back-offs at 90%"],
      ["front_squat", "secondary", 3, 5, 6, 180],
      ["bulgarian_split_squat", "secondary", 2, 6, 8, 120],
      ["leg_curl", "accessory", 3, 8, 12, 60],
      ["calf_raise", "accessory", 3, 10, 15, 60, undefined, { optional: true }],
      ["pallof_press", "core", 3, 12, 12, 45, undefined, { optional: true }],
    ]),
    bs("str_bench", "Bench Day", ["chest", "shoulders", "triceps", "back"], [
      ["bench_press", "main", 5, 3, 5, 240, "Top set, then back-offs at 90%"],
      ["incline_bench", "secondary", 3, 6, 8, 180],
      ["chest_supported_row", "secondary", 3, 8, 10, 90],
      ["tricep_pushdown", "accessory", 3, 10, 12, 60],
      ["lateral_raise", "accessory", 3, 12, 15, 60, undefined, { optional: true }],
    ]),
    bs("str_deadlift", "Deadlift Day", ["back", "hamstrings", "glutes"], [
      ["trap_bar_deadlift", "main", 5, 3, 5, 240, "Top set, then back-offs at 90%"],
      ["rdl", "secondary", 3, 6, 8, 180],
      ["barbell_row", "secondary", 4, 6, 8, 150],
      ["weighted_pullup", "secondary", 3, 5, 8, 120],
      ["farmer_carry", "carry", 3, 40, 40, 90, "40 m walks for grip strength", { optional: true }],
      ["hanging_knee_raise", "core", 3, 12, 15, 60, undefined, { optional: true }],
    ]),
    bs("str_ohp", "Press Day", ["shoulders", "chest", "back", "biceps", "triceps"], [
      ["ohp", "main", 5, 3, 5, 240, "Top set, then back-offs at 90%"],
      ["incline_db_press", "secondary", 3, 8, 10, 120],
      ["pullup", "secondary", 3, 6, 10, 120],
      ["cable_row", "secondary", 2, 8, 12, 90],
      ["barbell_curl", "accessory", 3, 8, 10, 60, undefined, { supersetGroup: "ss_str_d4" }],
      ["overhead_tricep_ext", "accessory", 3, 10, 12, 60, undefined, { supersetGroup: "ss_str_d4" }],
      ["face_pull", "accessory", 3, 15, 20, 60, "Shoulder health"],
    ]),
  ],
};

// ───────────────────────────── Minimum Dose, 2 days ─────────────────────────────

const md = dayFor("general_fitness", "beginner");
const minimumDose: ProgramTemplate = {
  id: "minimum_dose_2day",
  name: "Minimum Dose, 2 days",
  summary: "Two short full-body sessions a week — the smallest program that still builds strength, muscle and the longevity basics.",
  description:
    "For busy weeks and new lifters. Two full-body sessions of about 35–45 minutes cover a squat, a hinge, a press and a pull each, plus single-leg work, a loaded carry, anti-extension core and one light power movement. Volume is deliberately at the minimum effective dose (about 4–8 hard sets per major muscle a week) — research shows that is enough to keep making progress for most people, and twice a week is a schedule people keep. Main lifts progress linearly with 1–2 reps in reserve; a deload follows every six training weeks.",
  goal: "general_fitness",
  difficulty: "beginner",
  daysPerWeek: 2,
  progression: "linear",
  blockWeeks: 6,
  days: [
    md("md_day_a", "Full Body A", ["quads", "chest", "back", "core"], [
      ["goblet_squat", "main", 3, 8, 12, 90],
      ["db_bench_press", "main", 4, 8, 12, 90],
      ["chest_supported_row", "secondary", 3, 10, 12, 75],
      ["b_stance_rdl", "secondary", 2, 8, 12, 75],
      ["dead_bug", "core", 2, 8, 12, 30, "Anti-extension"],
      ["farmer_carry", "carry", 2, 40, 40, 75],
    ]),
    md("md_day_b", "Full Body B", ["hamstrings", "glutes", "back", "shoulders"], [
      ["kettlebell_swing", "power", 2, 10, 10, 60, "Light and explosive"],
      ["trap_bar_deadlift", "main", 3, 5, 8, 120],
      ["lat_pulldown", "main", 3, 8, 12, 90],
      ["db_ohp", "secondary", 3, 8, 10, 75],
      ["reverse_lunge", "secondary", 2, 8, 10, 75],
    ]),
  ],
};

// ───────────────────────────── Upper/Lower Hypertrophy, 4 days ─────────────────────────────

const ul = dayFor("build_muscle", "intermediate");
const upperLowerHypertrophy: ProgramTemplate = {
  id: "upper_lower_hypertrophy_4day",
  name: "Upper/Lower Hypertrophy, 4 days",
  summary: "The classic four-day upper/lower split for muscle: every muscle twice a week, 12–18 hard sets per major muscle.",
  description:
    "Two upper and two lower sessions a week. The first upper and lower days lean heavier (6–10 reps on the main lifts), the second pair leans on volume (8–15). Compounds stop with 1–2 reps in reserve, accessories with 1; loads use double progression — add reps to the top of the range, then add the smallest increment. Arms are trained in supersets to save time, and a deload follows every six training weeks. Weekly volume sits in the intermediate hypertrophy band for every major muscle.",
  goal: "build_muscle",
  difficulty: "intermediate",
  daysPerWeek: 4,
  progression: "double",
  blockWeeks: 6,
  days: [
    ul("ulh_upper_a", "Upper A", ["chest", "back", "shoulders", "biceps", "triceps"], [
      ["bench_press", "main", 4, 6, 10, 150],
      ["chest_supported_row", "main", 4, 8, 12, 120],
      ["incline_db_press", "secondary", 4, 8, 12, 90],
      ["lat_pulldown", "secondary", 3, 8, 12, 90],
      ["lateral_raise", "accessory", 3, 12, 15, 60],
      ["db_curl", "accessory", 3, 10, 15, 60, undefined, { supersetGroup: "ss_ulh_a" }],
      ["tricep_pushdown", "accessory", 3, 10, 15, 60, undefined, { supersetGroup: "ss_ulh_a" }],
    ]),
    ul("ulh_lower_a", "Lower A", ["quads", "glutes", "hamstrings", "calves"], [
      ["back_squat", "main", 4, 6, 10, 150],
      ["rdl", "secondary", 3, 8, 10, 120],
      ["bulgarian_split_squat", "secondary", 3, 8, 12, 90],
      ["leg_curl", "accessory", 3, 10, 15, 60],
      ["calf_raise", "accessory", 4, 10, 15, 60],
      ["hanging_knee_raise", "core", 2, 10, 15, 45],
    ]),
    ul("ulh_upper_b", "Upper B", ["shoulders", "back", "chest", "biceps", "triceps"], [
      ["ohp", "main", 3, 8, 12, 120],
      ["pullup", "main", 4, 6, 12, 120],
      ["db_bench_press", "secondary", 4, 10, 15, 90],
      ["cable_row", "secondary", 3, 10, 15, 90],
      ["face_pull", "accessory", 3, 12, 15, 60],
      ["hammer_curl", "accessory", 3, 10, 15, 60, undefined, { supersetGroup: "ss_ulh_b" }],
      ["overhead_tricep_ext", "accessory", 3, 10, 15, 60, undefined, { supersetGroup: "ss_ulh_b" }],
    ]),
    ul("ulh_lower_b", "Lower B", ["hamstrings", "glutes", "quads", "calves"], [
      ["trap_bar_deadlift", "main", 3, 6, 10, 150],
      ["leg_press", "secondary", 3, 10, 15, 90],
      ["walking_lunge", "secondary", 2, 10, 12, 90],
      ["hip_thrust", "secondary", 3, 8, 12, 90],
      ["leg_extension", "accessory", 3, 12, 15, 60],
      ["seated_calf_raise", "accessory", 3, 12, 20, 60],
      ["pallof_press", "core", 2, 12, 12, 45],
    ]),
  ],
};

// ───────────────────────────── Race Strength & Metcon, 3 days ─────────────────────────────

const rs = dayFor("hyrox", "intermediate");
const inMetcon = { supersetGroup: METCON_GROUP };
const raceStrength: ProgramTemplate = {
  id: "race_strength_3day",
  name: "Race Strength & Metcon, 3 days",
  summary: "Two heavy full-body days that finish on race stations and one metcon with a 1 km run every round. All eight stations, every week.",
  description:
    "Lifting for a race of eight 1 km runs with a station after each. The two strength days keep the main lifts heavy and low in reps, then finish with three rounds of race stations. The third day is a metcon: a trap-bar deadlift, then four rounds of a 1 km run, a sled push, burpee broad jumps and a farmers carry with no rest inside a round. Station weights start light and go up as you cover the full distance or every rep; the run is always 1 km, at a pace you can repeat. Every sixth week of training is followed by a lighter deload week. It needs a sled, a ski erg and a rower, and it leaves your easy and long runs to the rest of the week. Not affiliated with HYROX.",
  goal: "hyrox",
  difficulty: "intermediate",
  daysPerWeek: 3,
  progression: "double",
  blockWeeks: 6,
  days: [
    rs("race_strength_a", "Strength A", ["quads", "chest", "back"], [
      ["back_squat", "main", 4, 4, 6, 180],
      ["bench_press", "secondary", 3, 6, 8, 120],
      ["barbell_row", "secondary", 3, 6, 8, 120],
      ["rdl", "secondary", 3, 6, 8, 120],
      ["sled_pull", "metcon", 3, 20, 30, 90, "Race station: 50 m", inMetcon],
      ["row_erg", "metcon", 3, 250, 250, 90, "Race station: 1,000 m", inMetcon],
      ["wall_ball", "metcon", 3, 15, 20, 90, "Race station: 100 reps", inMetcon],
    ]),
    rs("race_metcon", "Metcon", ["hamstrings", "glutes", "quads"], [
      ["trap_bar_deadlift", "main", 4, 4, 6, 180],
      ["run", "metcon", 4, 1000, 1000, 60, "A pace you can repeat every round", inMetcon],
      ["sled_push", "metcon", 4, 20, 30, 60, "Race station: 50 m", inMetcon],
      ["burpee_broad_jump", "metcon", 4, 20, 30, 60, "Race station: 80 m", inMetcon],
      ["farmer_carry", "metcon", 4, 40, 50, 60, "Race station: 200 m", inMetcon],
    ]),
    rs("race_strength_b", "Strength B", ["glutes", "shoulders", "back"], [
      ["bulgarian_split_squat", "main", 4, 6, 8, 150],
      ["ohp", "secondary", 3, 5, 8, 120],
      ["pullup", "secondary", 4, 5, 8, 120],
      ["hip_thrust", "secondary", 3, 6, 10, 120],
      ["pallof_press", "core", 3, 10, 12, 45],
      ["ski_erg", "metcon", 3, 250, 250, 90, "Race station: 1,000 m", inMetcon],
      ["walking_lunge", "metcon", 3, 10, 12, 90, "Race station: 100 m", inMetcon],
    ]),
  ],
};

export const PROGRAM_TEMPLATES: readonly ProgramTemplate[] = [
  longevityFoundations,
  longevityStrength,
  musclePower,
  noviceStrength,
  kettlebellPractice,
  barbellStrength,
  minimumDose,
  upperLowerHypertrophy,
  raceStrength,
];

/** Retired template id → current id. Ids have been kept stable so far; add entries here if one ever changes. */
export const PROGRAM_ALIASES: Readonly<Record<Id, Id>> = {};

export function getProgramTemplate(id: Id): ProgramTemplate | undefined {
  const real = PROGRAM_ALIASES[id] ?? id;
  return PROGRAM_TEMPLATES.find((p) => p.id === real);
}

/**
 * A user-owned copy of a library template. Day ids are namespaced by the program id so two
 * instances never collide. Pure: the caller supplies the time and (optionally) the id.
 */
export function instantiateProgram(template: ProgramTemplate, now: Timestamp, opts: { id?: Id } = {}): Program {
  const id = opts.id ?? `${template.id}-${now}`;
  const { id: templateId, days, ...rest } = template;
  return {
    ...rest,
    id,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    source: "library",
    libraryId: templateId,
    days: days.map((d) => ({
      ...d,
      id: `${id}:${d.id}`,
      focus: [...d.focus],
      exercises: d.exercises.map((e) => ({ ...e })),
    })),
  };
}
