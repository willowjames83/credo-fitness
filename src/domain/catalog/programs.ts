/**
 * The six library programs from ios/Credo/Credo/Data/ProgramLibrary.swift as templates.
 *
 * Conventions shared with the rest of the engine:
 *  - `days` is the ordered cycle performed through a week, and `days.length === daysPerWeek`
 *    (the program state advances one day per session and one week per full cycle).
 *  - Rep targets follow the exercise's tracking mode: seconds for timed holds, metres for
 *    carries (the iOS "1 rep = one 40 m walk" became 40 m).
 *
 * Fixes relative to the iOS data: Simple & Sinister claimed 6 days but defined 1 — it now has
 * six sessions alternating full and easy practice. Starting Strength alternates A/B across a
 * 3-day week (A·B·A). Each program has an explicit deload cadence (`blockWeeks`).
 */
import type { Id, Program, ProgramDay, ProgramExercise, SyncMeta, Timestamp } from "../types";

export type ProgramTemplate = Omit<Program, keyof SyncMeta | "libraryId" | "source"> & { id: Id };

type Row = [id: Id, sets: number, repMin: number, repMax: number, restS: number, notes?: string, opts?: Partial<ProgramExercise>];

function day(id: Id, label: string, focus: ProgramDay["focus"], rows: Row[]): ProgramDay {
  return {
    id,
    label,
    focus,
    exercises: rows.map(([exerciseId, sets, repMin, repMax, restS, notes, opts]) => {
      const pe: ProgramExercise = { exerciseId, sets, repMin, repMax, restS };
      if (notes) pe.notes = notes;
      return { ...pe, ...opts };
    }),
  };
}

const mcgill = (sets: number, rest = 20, prefix = "McGill Big 3"): Row[] => [
  ["bird_dog", sets, 8, 8, rest, `${prefix} — hold 5 s each rep`],
  ["mcgill_curlup", sets, 6, 6, rest, `${prefix} — hold 8–10 s, descending pyramid 6-4-2`],
  ["side_plank", sets, 20, 20, rest, `${prefix} — 20 s per side`],
];

// ───────────────────────────── A) Longevity Foundations ─────────────────────────────

const longevityFoundations: ProgramTemplate = {
  id: "longevity_foundations_3day",
  name: "Longevity Foundations",
  summary: "Dan John's 5 essential movement patterns with McGill stability warmups and loaded carries every session.",
  description:
    "Built on Dan John's principle that all human movement reduces to five patterns — push, pull, hinge, squat, and carry — this program adds Stuart McGill's Big 3 core exercises as a non-negotiable warmup. Every session ends with farmer carries, which both Attia and Dan John consider among the most important exercises for real-world function. Linear progression keeps it simple: add weight when you hit the top of the rep range. Perfect for beginners or anyone returning to training with a longevity mindset.",
  goal: "longevity",
  difficulty: "beginner",
  daysPerWeek: 3,
  progression: "linear",
  blockWeeks: 6,
  days: [
    day("lf_day_a", "Squat & Push", ["quads", "glutes", "chest", "core"], [
      ...mcgill(3),
      ["goblet_squat", 3, 8, 12, 90, "Dan John's teaching squat — sit between your knees"],
      ["bench_press", 3, 8, 10, 120],
      ["barbell_row", 3, 8, 10, 120, "Pull balance for every push"],
      ["farmer_carry", 3, 40, 40, 90, "40 m walks — grip and core. Target: ½ bodyweight per hand"],
    ]),
    day("lf_day_b", "Hinge & Pull", ["hamstrings", "glutes", "back", "core"], [
      ...mcgill(3),
      ["deadlift", 3, 5, 5, 180, "The foundational hinge pattern"],
      ["pullup", 3, 5, 10, 120, "Scale with bands if needed"],
      ["ohp", 3, 8, 10, 120, "Push balance"],
      ["farmer_carry", 3, 40, 40, 90, "40 m walks"],
    ]),
    day("lf_day_c", "Full Body & Power", ["quads", "chest", "back", "core"], [
      ...mcgill(3),
      ["back_squat", 3, 6, 8, 150],
      ["incline_db_press", 3, 10, 12, 90],
      ["cable_row", 3, 10, 12, 90],
      ["med_ball_slam", 3, 8, 10, 60, "Power preservation — explosive fast-twitch training"],
      ["farmer_carry", 3, 40, 40, 90, "40 m walks"],
    ]),
  ],
};

// ───────────────────────────── B) Attia Strength Protocol ─────────────────────────────

const attiaStrength: ProgramTemplate = {
  id: "attia_strength_4day",
  name: "Attia Strength Protocol",
  summary: "Attia's 4-pillar framework: stability warmup, compound strength, loaded carries every session.",
  description:
    "Modeled on Peter Attia's personal training approach, this upper/lower split integrates stability work before every session, emphasizes exercises with the highest carryover to real-world function (hex bar deadlifts, hip thrusts, goblet squats, farmer carries), and uses monthly A/B periodization — alternating strength blocks (4-6 reps) with hypertrophy blocks (8-12 reps). The Centenarian Decathlon philosophy drives exercise selection: every movement maps to a task you'll want to perform in your marginal decade.",
  goal: "longevity",
  difficulty: "intermediate",
  daysPerWeek: 4,
  progression: "double",
  blockWeeks: 4,
  days: [
    day("attia_upper_a", "Upper Strength", ["chest", "back", "shoulders", "core"], [
      ...mcgill(2, 20, "Stability warmup"),
      ["dead_hang", 2, 30, 30, 30, "30 s hold — work toward 2 min (Attia benchmark)"],
      ["bench_press", 4, 4, 6, 150, "Schedule A: strength range"],
      ["barbell_row", 4, 4, 6, 150],
      ["db_ohp", 3, 6, 8, 120],
      ["face_pull", 3, 12, 15, 60, "Shoulder health — external rotation at top"],
      ["farmer_carry", 3, 40, 40, 90, "40 m walks — target ½ BW per hand"],
    ]),
    day("attia_lower_a", "Lower Strength", ["quads", "glutes", "hamstrings", "core"], [
      ...mcgill(2, 20, "Stability warmup"),
      ["trap_bar_deadlift", 4, 4, 6, 180, "Attia's preferred deadlift variation — safer spine position"],
      ["goblet_squat", 3, 8, 10, 90, "Quality squat pattern work"],
      ["hip_thrust", 3, 8, 12, 90, "Glute strength for hip extension capacity"],
      ["bulgarian_split_squat", 3, 8, 10, 90, "Unilateral — critical for balance and fall prevention"],
      ["farmer_carry", 3, 40, 40, 90, "40 m walks"],
    ]),
    day("attia_upper_b", "Upper Hypertrophy", ["chest", "back", "shoulders", "biceps", "triceps"], [
      ...mcgill(2, 20, "Stability warmup"),
      ["dead_hang", 2, 30, 30, 30, "30 s hold"],
      ["incline_bench", 4, 8, 12, 90, "Schedule B: hypertrophy range"],
      ["weighted_pullup", 4, 8, 10, 120],
      ["ohp", 3, 8, 10, 90],
      ["cable_row", 3, 10, 12, 90],
      ["barbell_curl", 3, 10, 12, 60, undefined, { supersetGroup: "ss_attia_ub1" }],
      ["tricep_pushdown", 3, 10, 12, 60, undefined, { supersetGroup: "ss_attia_ub1" }],
      ["farmer_carry", 2, 40, 40, 90, "40 m walks"],
    ]),
    day("attia_lower_b", "Lower Hypertrophy", ["quads", "glutes", "hamstrings", "core"], [
      ...mcgill(2, 20, "Stability warmup"),
      ["front_squat", 4, 8, 10, 120],
      ["rdl", 3, 10, 12, 90],
      ["hip_thrust", 3, 10, 15, 90],
      ["walking_lunge", 3, 12, 12, 90, "Per side — unilateral balance work"],
      ["hanging_knee_raise", 3, 12, 15, 60],
      ["farmer_carry", 2, 40, 40, 90, "40 m walks"],
    ]),
  ],
};

// ───────────────────────────── C) Huberman Weekly Protocol ─────────────────────────────

const hubermanWeekly: ProgramTemplate = {
  id: "huberman_weekly_5day",
  name: "Huberman Weekly Protocol",
  summary: "Huberman's research-backed weekly template with monthly A/B periodization and power preservation.",
  description:
    "Based on Andrew Huberman's Foundational Fitness Protocol and his collaboration with exercise scientist Andy Galpin. Three resistance days (legs, torso, arms), one power/conditioning day (kettlebell swings + med ball work), and a cardio day. Alternate monthly between Schedule A (4-8 reps, 3-4 sets, strength focus) and Schedule B (8-15 reps, 2-3 sets, hypertrophy focus). Sessions stay under 75 minutes to manage cortisol. Use the physiological sigh between sets: two inhales through nose, one exhale through mouth.",
  goal: "build_muscle",
  difficulty: "intermediate",
  daysPerWeek: 5,
  progression: "undulating",
  blockWeeks: 4,
  days: [
    day("hub_legs", "Legs", ["quads", "glutes", "hamstrings", "calves"], [
      ["bird_dog", 2, 8, 8, 20, "Quick stability warmup"],
      ["side_plank", 2, 20, 20, 20, "20 s per side"],
      ["back_squat", 4, 4, 8, 150, "Schedule A: 4-6 reps / Schedule B: 8-12 reps"],
      ["rdl", 3, 8, 10, 120],
      ["leg_press", 3, 10, 12, 120],
      ["leg_curl", 3, 10, 12, 60],
      ["calf_raise", 4, 12, 15, 60],
    ]),
    day("hub_torso", "Torso Push & Pull", ["chest", "back", "shoulders"], [
      ["bird_dog", 2, 8, 8, 20, "Stability warmup"],
      ["side_plank", 2, 20, 20, 20, "20 s per side"],
      ["bench_press", 4, 4, 8, 150, "Schedule A: 4-6 reps / Schedule B: 8-12 reps"],
      ["barbell_row", 4, 6, 8, 120],
      ["incline_db_press", 3, 8, 12, 90],
      ["weighted_pullup", 3, 6, 8, 120],
      ["face_pull", 3, 12, 15, 60, "Shoulder health"],
      ["farmer_carry", 2, 40, 40, 90, "40 m walks"],
    ]),
    day("hub_power", "Power & Conditioning", ["glutes", "hamstrings", "core"], [
      ["kettlebell_swing", 5, 10, 10, 90, "Explosive hip drive — power preservation for aging"],
      ["med_ball_slam", 3, 8, 10, 60, "Full-body power — fast-twitch fiber maintenance"],
      ["goblet_squat", 3, 10, 12, 60, "Active recovery between power sets"],
      ["pallof_press", 3, 12, 12, 60, "Anti-rotation core work"],
    ]),
    day("hub_arms", "Arms & Accessories", ["biceps", "triceps", "shoulders", "core"], [
      ["barbell_curl", 3, 10, 12, 60, undefined, { supersetGroup: "ss_hub_arms1" }],
      ["tricep_pushdown", 3, 10, 12, 60, undefined, { supersetGroup: "ss_hub_arms1" }],
      ["hammer_curl", 3, 10, 12, 60, undefined, { supersetGroup: "ss_hub_arms2" }],
      ["overhead_tricep_ext", 3, 10, 12, 60, undefined, { supersetGroup: "ss_hub_arms2" }],
      ["lateral_raise", 3, 12, 15, 60],
      ["pallof_press", 3, 12, 12, 60],
      ["dead_hang", 3, 30, 60, 60, "Longevity benchmark: work toward 2 minutes"],
    ]),
    day("hub_cardio", "Cardio Day", ["quads"], [
      [
        "wall_sit",
        3,
        45,
        60,
        60,
        "Optional: isometric leg endurance. Log Zone 2 cardio (30-60 min) and any VO2max intervals (4 min on / 4 min off × 4-6 rounds) in the Cardio tab.",
        { optional: true },
      ],
    ]),
  ],
};

// ───────────────────────────── D) Starting Strength ─────────────────────────────

const ssA = (id: Id): ProgramDay =>
  day(id, "Workout A", ["quads", "shoulders", "back", "glutes"], [
    ["back_squat", 3, 5, 5, 240, "Add 2.5 kg every session"],
    ["ohp", 3, 5, 5, 180, "Add 2.5 kg every session"],
    ["deadlift", 1, 5, 5, 240, "One heavy set of 5. Add 5 kg every session"],
  ]);

const startingStrength: ProgramTemplate = {
  id: "starting_strength_3day",
  name: "Starting Strength",
  summary: "Rippetoe's proven novice linear progression. Squat every session, add weight every workout.",
  description:
    "Mark Rippetoe's Starting Strength is the most systematized novice barbell program ever published. Built on one principle: untrained individuals can add weight every 48-72 hours. Two alternating workouts, three days per week, using only compound barbell movements that train the most muscle mass across the longest range of motion with the heaviest loads. Add 2.5-5 kg per session on squats and deadlifts, 2.5 kg on presses. Simple, brutal, effective. As Rippetoe says: 'Strong people are harder to kill than weak people and more useful in general.'",
  goal: "increase_strength",
  difficulty: "beginner",
  daysPerWeek: 3,
  progression: "linear",
  blockWeeks: 0,
  days: [
    ssA("ss_workout_a"),
    day("ss_workout_b", "Workout B", ["quads", "chest", "back", "glutes"], [
      ["back_squat", 3, 5, 5, 240, "Add 2.5 kg every session"],
      ["bench_press", 3, 5, 5, 180, "Add 2.5 kg every session"],
      ["deadlift", 1, 5, 5, 240, "One heavy set of 5. Add 5 kg every session"],
    ]),
    ssA("ss_workout_a2"),
  ],
};

// ───────────────────────────── E) Simple & Sinister ─────────────────────────────

const snsFull = (id: Id): ProgramDay =>
  day(id, "Swings & Get-Ups", ["glutes", "hamstrings", "core", "shoulders"], [
    ["bird_dog", 3, 5, 5, 15, "Quick spinal warmup"],
    ["goblet_squat", 3, 5, 5, 30, "Prying goblet squat — hip mobility warmup"],
    ["kettlebell_swing", 10, 10, 10, 30, "One-arm swings. Target: all 100 reps in 5 minutes. Simple standard: 32 kg (men) / 24 kg (women)"],
    ["turkish_getup", 10, 1, 1, 60, "Alternate sides each rep. Target: 10 in 10 minutes. Simple standard: 32 kg (men) / 24 kg (women)"],
  ]);

const snsEasy = (id: Id): ProgramDay =>
  day(id, "Easy Practice", ["glutes", "hamstrings", "core", "shoulders"], [
    ["bird_dog", 3, 5, 5, 15, "Quick spinal warmup"],
    ["goblet_squat", 3, 5, 5, 30, "Prying goblet squat"],
    ["kettlebell_swing", 6, 10, 10, 45, "Easy day: a lighter bell or fewer sets. Leave feeling fresher than you started"],
    ["turkish_getup", 6, 1, 1, 60, "Easy day: alternate sides, smooth and unhurried"],
  ]);

const simpleSinister: ProgramTemplate = {
  id: "simple_sinister_6day",
  name: "Simple & Sinister",
  summary: "Pavel's minimalist masterpiece: 100 swings and 10 get-ups in under 20 minutes, practised up to 6 days a week.",
  description:
    "Pavel Tsatsouline's Simple & Sinister treats strength as a skill to be practiced, not a capacity to be exhausted. The program is two exercises: 100 one-arm kettlebell swings (10 sets of 10) and 10 Turkish get-ups (alternating sides). Together they train the hinge pattern, grip, core stability, shoulder health, and whole-body coordination. Practice alternates full sessions with easy sessions so six days a week stays sustainable. The 'Simple' standard is a 32 kg bell for men, 24 kg for women. Anti-glycolytic by design — you should feel energized after each session, not destroyed.",
  goal: "longevity",
  difficulty: "beginner",
  daysPerWeek: 6,
  progression: "linear",
  blockWeeks: 0,
  days: [snsFull("sns_day1"), snsEasy("sns_day2"), snsFull("sns_day3"), snsEasy("sns_day4"), snsFull("sns_day5"), snsEasy("sns_day6")],
};

// ───────────────────────────── F) Strength Focus ─────────────────────────────

const strengthFocus: ProgramTemplate = {
  id: "strength_4day",
  name: "Strength Focus",
  summary: "Heavy compound lifts with low reps and long rest for maximal strength gains.",
  description:
    "This program prioritizes absolute strength through heavy compounds in the 3-5 rep range with extended rest periods. Each session is built around one or two main lifts followed by targeted accessories to address weaknesses. Designed for experienced lifters who have a solid technical foundation and want to push their 1RM potential.",
  goal: "increase_strength",
  difficulty: "advanced",
  daysPerWeek: 4,
  progression: "linear",
  blockWeeks: 4,
  days: [
    day("str_squat", "Squat Day", ["quads", "glutes", "core"], [
      ["back_squat", 5, 3, 5, 240, "Main lift - work up to top set"],
      ["front_squat", 3, 5, 6, 180, "Supplemental quad work"],
      ["leg_press", 3, 8, 10, 120],
      ["leg_curl", 3, 10, 12, 60],
      ["calf_raise", 4, 12, 15, 60, undefined, { optional: true }],
      ["pallof_press", 3, 12, 12, 60, undefined, { optional: true }],
    ]),
    day("str_bench", "Bench Day", ["chest", "shoulders", "triceps"], [
      ["bench_press", 5, 3, 5, 240, "Main lift - work up to top set"],
      ["incline_bench", 3, 6, 8, 180],
      ["ohp", 3, 6, 8, 150],
      ["tricep_pushdown", 3, 10, 12, 60],
      ["lateral_raise", 3, 12, 15, 60, undefined, { optional: true }],
    ]),
    day("str_deadlift", "Deadlift Day", ["back", "hamstrings", "glutes"], [
      ["trap_bar_deadlift", 5, 3, 5, 240, "Main lift - work up to top set"],
      ["rdl", 3, 6, 8, 180],
      ["barbell_row", 4, 6, 8, 150],
      ["weighted_pullup", 3, 5, 8, 120],
      ["farmer_carry", 3, 40, 40, 90, "40 m walks for grip strength", { optional: true }],
      ["hanging_knee_raise", 3, 12, 15, 60, undefined, { optional: true }],
    ]),
    day("str_ohp", "OHP Day", ["shoulders", "chest", "back", "biceps", "triceps"], [
      ["ohp", 5, 3, 5, 240, "Main lift - work up to top set"],
      ["incline_db_press", 3, 8, 10, 120],
      ["pullup", 4, 6, 10, 120],
      ["barbell_curl", 3, 8, 10, 60, undefined, { supersetGroup: "ss_str_d4" }],
      ["overhead_tricep_ext", 3, 10, 12, 60, undefined, { supersetGroup: "ss_str_d4" }],
      ["face_pull", 3, 15, 20, 60, "Shoulder health"],
    ]),
  ],
};

export const PROGRAM_TEMPLATES: readonly ProgramTemplate[] = [
  longevityFoundations,
  attiaStrength,
  hubermanWeekly,
  startingStrength,
  simpleSinister,
  strengthFocus,
];

export function getProgramTemplate(id: Id): ProgramTemplate | undefined {
  return PROGRAM_TEMPLATES.find((p) => p.id === id);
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
