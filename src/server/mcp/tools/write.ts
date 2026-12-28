import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  BENCHMARK_BY_ID,
  LIFT_BENCHMARK_IDS,
  PROGRAM_TEMPLATES,
  SINGLETON_ID,
  advanceProgramState,
  ageFrom,
  currentBodyMassKg,
  currentProteinTargetG,
  epley,
  estimateDurationMin,
  getExercise,
  getProgramTemplate,
  instantiateProgram,
  isLive,
  maxHeartRate,
  prsForWorkout,
  proteinByDay,
  weeklyZone2Minutes,
  type BenchmarkId,
  type BenchmarkResult,
  type BodyMetric,
  type CardioSession,
  type CollectionName,
  type ExerciseSetting,
  type MuscleGroup,
  type Program,
  type ProgramState,
  type ProteinEntry,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from "@/domain";
import { DEFAULT_ZONE2_TARGET_MIN } from "@/domain";
import { loggedAtFor } from "@/domain/nutrition/week";
import { defineTool, ToolFailure } from "./define";
import {
  dayInput,
  distanceToM,
  distanceUnitInput,
  exerciseName,
  fmtMass,
  iso,
  latestDay,
  mass,
  massToKg,
  ordinal,
  parseWhen,
  requireExercise,
  timezoneInput,
  todayIn,
  unitInput,
  whenInput,
} from "../format";
import { benchmarkDisplay, benchmarkPercentileFor } from "./pillars";
import { prJson, prText } from "./training";
import { DELETE_WINDOW_MS } from "../context";
import { requireDb } from "../../db";
import { RecordValidationError, readRefs, validateChangeSet, type ChangeSet, type RecordRef } from "../../records";

const WRITE = { destructiveHint: false, idempotentHint: false } as const;

function meta(now: number) {
  return { id: randomUUID(), createdAt: now, updatedAt: now, deletedAt: null };
}

const notesInput = z.string().max(2_000).optional().describe("Free-text notes.");

// ───────────────────────────── log_workout ─────────────────────────────

const setInput = z.strictObject({
  weight: z.number().min(0).max(2_000).optional().describe("Load in the weight unit (per hand/side for per-side exercises; added load for bodyweight exercises). Omit or 0 for bodyweight."),
  reps: z.number().int().min(0).max(1_000).optional().describe("Reps (weight_reps and bodyweight_reps exercises)."),
  duration_s: z.number().min(0).max(36_000).optional().describe("Seconds (duration exercises such as planks; optional for carries)."),
  distance_m: z.number().min(0).max(10_000).optional().describe("Metres (carries)."),
  rir: z.number().min(0).max(10).optional().describe("Reps in reserve on this set."),
  warmup: z.boolean().optional().describe("A warm-up set (does not count toward PRs or scores). Default false."),
});

const exerciseInput = z.strictObject({
  exercise_id: z.string().min(1).max(128).describe("Exercise id from search_exercises."),
  sets: z.array(setInput).min(1).max(30),
  rir: z.number().int().min(0).max(5).optional().describe("Effort after the exercise: reps in reserve on the hardest set (3 = three or more)."),
  notes: notesInput,
});

export const logWorkout = defineTool({
  name: "log_workout",
  title: "Log a workout",
  description:
    "Save a completed strength workout. Give each exercise by id with its sets: weight × reps for weighted lifts, reps (plus optional " +
    "added weight) for bodyweight moves, duration_s for timed holds, distance_m (or duration_s) with weight per hand for carries. " +
    "Weights are in the user's unit unless `unit` says otherwise. Bodyweight at the time is recorded automatically. " +
    "Returns the workout id and any personal records it set. Ask the user before logging if anything is ambiguous.",
  kind: "write",
  annotations: WRITE,
  input: {
    name: z.string().trim().min(1).max(120).optional().describe("Session name, e.g. \"Upper A\". Default \"Workout\"."),
    started_at: whenInput.optional(),
    duration_min: z.number().min(1).max(600).optional().describe("Session length in minutes. Default: estimated from the sets."),
    exercises: z.array(exerciseInput).min(1).max(40),
    notes: notesInput,
    program_day_id: z
      .string()
      .max(200)
      .optional()
      .describe("If this was the active program's next day (see get_program → nextSession.dayId), pass it to advance the program."),
    unit: unitInput,
  },
  output: { workoutId: z.string(), prs: z.array(z.looseObject({})), summary: z.looseObject({}) },
  async run(args, ctx) {
    const data = await ctx.data();
    const { mass: unit } = await ctx.units({ mass: args.unit });
    const startedAt = parseWhen(args.started_at, ctx.now, "started_at");

    const exercises: WorkoutExercise[] = args.exercises.map((ex) => {
      const def = requireExercise(ex.exercise_id, data.customExercises);
      const sets: WorkoutSet[] = ex.sets.map((s, j) => {
        const where = `${def.name}, set ${j + 1}`;
        const massKg = s.weight ? massToKg(s.weight, unit) : 0;
        switch (def.tracking) {
          case "weight_reps":
          case "bodyweight_reps":
            if (s.reps == null) throw new ToolFailure(`${where}: reps are required for ${def.name}.`);
            break;
          case "duration":
            if (s.duration_s == null) throw new ToolFailure(`${where}: duration_s is required for ${def.name} (a timed exercise).`);
            break;
          case "carry":
            if (s.distance_m == null && s.duration_s == null) throw new ToolFailure(`${where}: give distance_m or duration_s for ${def.name} (a carry).`);
            break;
        }
        return {
          id: randomUUID(),
          kind: s.warmup ? "warmup" : "working",
          massKg,
          reps: s.reps ?? null,
          durationS: s.duration_s ?? null,
          distanceM: s.distance_m ?? null,
          rir: s.rir ?? null,
          completedAt: null,
        };
      });
      const working = sets.filter((s) => s.kind === "working");
      const reps = working.map((s) => s.reps ?? s.durationS ?? s.distanceM ?? 0);
      return {
        id: randomUUID(),
        exerciseId: def.id,
        target: {
          sets: Math.max(1, working.length),
          repMin: reps.length ? Math.round(Math.min(...reps)) : def.defaults.repMin,
          repMax: reps.length ? Math.round(Math.max(...reps)) : def.defaults.repMax,
          restS: def.defaults.restS,
        },
        recommendedKg: null,
        rationale: null,
        supersetGroup: null,
        sets,
        rir: ex.rir ?? null,
        ...(ex.notes ? { notes: ex.notes } : {}),
      };
    });

    const durationMin = args.duration_min ?? Math.max(10, estimateDurationMin(exercises, data.customExercises));
    const endedAt = Math.min(ctx.now, startedAt + durationMin * 60_000);
    // Spread completion times across the session so set times are realistic and ordered.
    const total = exercises.reduce((n, e) => n + e.sets.length, 0);
    let k = 0;
    for (const e of exercises) {
      for (const s of e.sets) s.completedAt = Math.round(startedAt + ((endedAt - startedAt) * ++k) / (total + 1));
    }

    const programState = data.programState;
    const activeProgram = data.programs.find((p) => isLive(p) && p.id === programState?.activeProgramId);
    const programDay = args.program_day_id ? activeProgram?.days.find((d) => d.id === args.program_day_id) : undefined;
    if (args.program_day_id && !programDay) {
      throw new ToolFailure("program_day_id is not a day of the active program. Leave it out, or check get_program.");
    }

    const workout: Workout = {
      ...meta(ctx.now),
      status: "completed",
      kind: "strength",
      name: args.name ?? programDay?.label ?? "Workout",
      startedAt,
      endedAt,
      programId: programDay ? activeProgram!.id : null,
      programDayId: programDay?.id ?? null,
      programWeek: programDay ? Math.max(1, programState?.week ?? 1) : null,
      gymProfileId: data.preferences?.activeGymProfileId ?? null,
      bodyMassKg: Math.round(currentBodyMassKg(data, startedAt) * 100) / 100,
      warmupDone: false,
      exercises,
      ...(args.notes ? { notes: args.notes } : {}),
    };

    const changes: { workouts: Workout[]; programState?: ProgramState[] } = { workouts: [workout] };
    let advanced = false;
    if (programDay && activeProgram && programState) {
      const expected = activeProgram.days[((programState.nextDayIndex % activeProgram.days.length) + activeProgram.days.length) % activeProgram.days.length];
      if (expected?.id === programDay.id) {
        changes.programState = [advanceProgramState(programState, activeProgram, ctx.now)];
        advanced = true;
      }
    }

    await ctx.write(changes, "log_workout", [{ collection: "workouts", id: workout.id }]);

    const prs = prsForWorkout([...data.workouts, workout], workout.id, data.benchmarkResults).map((pr) => prJson(pr, data, unit));
    const workingSets = exercises.reduce((n, e) => n + e.sets.filter((s) => s.kind === "working").length, 0);
    const text = [
      `Logged "${workout.name}" on ${iso(startedAt)!.slice(0, 10)}: ${exercises.length} exercise${exercises.length === 1 ? "" : "s"}, ${workingSets} working sets (id ${workout.id}).`,
      prs.length ? `New PRs: ${prs.map((pr) => prText(pr, unit)).join(", ")}.` : "No new PRs.",
      advanced ? "Advanced the program to its next day." : null,
      "It reaches the user's devices on their next sync. Undo with delete_record within 24 hours if this was a mistake.",
    ].filter(Boolean);
    return {
      structured: {
        workoutId: workout.id,
        prs,
        summary: {
          name: workout.name,
          startedAt: iso(startedAt),
          durationMin,
          exercises: exercises.map((e) => exerciseName(e.exerciseId, data.customExercises)),
          workingSets,
          bodyweight: mass(workout.bodyMassKg, unit),
          programAdvanced: advanced,
          unit,
        },
      },
      text: text.join("\n"),
    };
  },
});

// ───────────────────────────── log_cardio_session ─────────────────────────────

export const logCardioSession = defineTool({
  name: "log_cardio_session",
  title: "Log cardio",
  description:
    "Save a cardio session: type, protocol (zone2, norwegian_4x4, intervals, tempo, free), duration, and optionally distance " +
    "(in the user's distance unit unless `distance_unit` says otherwise), average/max heart rate, RPE, power and notes. " +
    "Zone 2 minutes are estimated from heart rate, protocol or RPE. Returns this week's Zone 2+ total.",
  kind: "write",
  annotations: WRITE,
  input: {
    type: z.enum(["run", "walk", "hike", "cycle", "row", "swim", "elliptical", "stairs", "ruck", "other"]),
    protocol: z.enum(["zone2", "norwegian_4x4", "intervals", "tempo", "free"]).optional().describe("Default: zone2 for easy aerobic work, else free."),
    duration_min: z.number().min(1).max(1_440),
    started_at: whenInput.optional(),
    distance: z.number().min(0).max(1_000).optional(),
    avg_hr: z.number().int().min(30).max(250).optional(),
    max_hr: z.number().int().min(30).max(250).optional(),
    rpe: z.number().min(1).max(10).optional().describe("Effort 1–10."),
    avg_watts: z.number().min(0).max(3_000).optional(),
    calories: z.number().min(0).max(20_000).optional(),
    notes: notesInput,
    distance_unit: distanceUnitInput,
  },
  output: { sessionId: z.string(), weekZone2Minutes: z.number(), weekTargetMinutes: z.number() },
  async run(args, ctx) {
    const data = await ctx.data();
    const { distance: du } = await ctx.units({ distance: args.distance_unit });
    const startedAt = parseWhen(args.started_at, ctx.now, "started_at");
    if (args.avg_hr && args.max_hr && args.avg_hr > args.max_hr) throw new ToolFailure("avg_hr cannot be above max_hr.");
    const session: CardioSession = {
      ...meta(ctx.now),
      type: args.type,
      protocol: args.protocol ?? "free",
      startedAt,
      durationS: Math.round(args.duration_min * 60),
      distanceM: args.distance != null ? distanceToM(args.distance, du) : null,
      avgHr: args.avg_hr ?? null,
      maxHr: args.max_hr ?? null,
      calories: args.calories ?? null,
      zoneSeconds: null,
      rpe: args.rpe ?? null,
      avgWatts: args.avg_watts ?? null,
      ...(args.notes ? { notes: args.notes } : {}),
      source: "manual",
    };
    await ctx.write({ cardioSessions: [session] }, "log_cardio_session", [{ collection: "cardioSessions", id: session.id }]);
    const age = data.profile ? ageFrom(data.profile.birthYear, ctx.now) : 40;
    const maxHr = maxHeartRate(age, data.preferences?.maxHrOverride);
    const z2 = weeklyZone2Minutes([...data.cardioSessions.filter(isLive), session], { asOf: ctx.now, maxHr, mode: "calendar" });
    const target = data.preferences?.zone2TargetMinPerWeek || DEFAULT_ZONE2_TARGET_MIN;
    return {
      structured: { sessionId: session.id, weekZone2Minutes: z2, weekTargetMinutes: target },
      text: `Logged ${args.duration_min} min ${args.type} (${session.protocol}) on ${iso(startedAt)!.slice(0, 10)} (id ${session.id}). This week: ${z2} of ${target} Zone 2+ minutes.`,
    };
  },
});

// ───────────────────────────── log_protein ─────────────────────────────

export const logProtein = defineTool({
  name: "log_protein",
  title: "Log protein",
  description:
    "Add grams of protein to a day (Credo tracks protein only — no calories or macros). Estimate grams from what the user ate if they " +
    "describe food; say what you assumed. Returns the day's total against the target.",
  kind: "write",
  annotations: WRITE,
  input: {
    grams: z.number().min(1).max(500).describe("Grams of protein."),
    label: z.string().trim().max(120).optional().describe("What it was, e.g. \"Greek yogurt\"."),
    day: dayInput.optional().describe("Day it counts toward (YYYY-MM-DD, user's local date). Default: today in `timezone`."),
    timezone: timezoneInput,
  },
  output: { entryId: z.string(), day: z.string(), dayTotalGrams: z.number(), targetGrams: z.number().nullable() },
  async run(args, ctx) {
    const data = await ctx.data();
    const day = args.day ?? todayIn(ctx.now, args.timezone);
    if (day > latestDay(ctx.now, args.timezone)) throw new ToolFailure("That day is in the future.");
    const entry: ProteinEntry = {
      ...meta(ctx.now),
      day,
      loggedAt: Math.min(ctx.now, loggedAtFor(day, ctx.now)),
      grams: Math.round(args.grams * 10) / 10,
      label: args.label || null,
      sourceId: null,
    };
    await ctx.write({ proteinEntries: [entry] }, "log_protein", [{ collection: "proteinEntries", id: entry.id }]);
    const total = Math.round((proteinByDay(data.proteinEntries.filter(isLive)).get(day) ?? 0) + entry.grams);
    const target = currentProteinTargetG(data, ctx.now) || null;
    return {
      structured: { entryId: entry.id, day, dayTotalGrams: total, targetGrams: target },
      text: `Added ${entry.grams} g${entry.label ? ` (${entry.label})` : ""} to ${day}: ${total} g${target ? ` of ${target} g (${Math.round((total / target) * 100)}%)` : ""}. Entry id ${entry.id}.`,
    };
  },
});

// ───────────────────────────── log_benchmark ─────────────────────────────

const BENCHMARK_IDS = [...BENCHMARK_BY_ID.keys()] as [BenchmarkId, ...BenchmarkId[]];

export const logBenchmark = defineTool({
  name: "log_benchmark",
  title: "Log a benchmark",
  description:
    "Save a benchmark test result. Lifts (hex_bar_deadlift, back_squat, bench_press): give weight and reps of the test set — the " +
    "estimated 1RM is computed. farmer_carry: weight per hand for 40 m. pull_ups, push_ups: reps in `value`. dead_hang, plank, " +
    "single_leg_balance, wall_sit, row_1000m: seconds in `value`. norwegian_4x4: average watts in `value`. vo2max: ml/kg/min in `value`. " +
    "Returns the percentile for the user's age and sex.",
  kind: "write",
  annotations: WRITE,
  input: {
    benchmark_id: z.enum(BENCHMARK_IDS),
    value: z.number().min(0).max(100_000).optional().describe("The result in the benchmark's unit (see description). Not used for lifts and farmer_carry."),
    weight: z.number().min(0).max(2_000).optional().describe("Lifts: test weight. farmer_carry: weight per hand. In the weight unit."),
    reps: z.number().int().min(1).max(30).optional().describe("Lifts: reps of the test set (1 for a true 1RM)."),
    tested_at: whenInput.optional(),
    notes: notesInput,
    unit: unitInput,
  },
  output: { resultId: z.string(), value: z.number(), unit: z.string(), percentile: z.number().nullable() },
  async run(args, ctx) {
    const data = await ctx.data();
    const { mass: unit } = await ctx.units({ mass: args.unit });
    const def = BENCHMARK_BY_ID.get(args.benchmark_id)!;
    const testedAt = parseWhen(args.tested_at, ctx.now, "tested_at");
    let value: number;
    let detail: BenchmarkResult["detail"] = null;
    if ((LIFT_BENCHMARK_IDS as readonly string[]).includes(def.id)) {
      if (args.weight == null || args.reps == null) throw new ToolFailure(`${def.name}: give the test set's weight and reps.`);
      const kg = massToKg(args.weight, unit);
      value = Math.round(epley(kg, args.reps) * 100) / 100;
      detail = { massKg: kg, reps: args.reps };
    } else if (def.id === "farmer_carry") {
      if (args.weight == null) throw new ToolFailure("farmer_carry: give the weight per hand.");
      value = massToKg(args.weight, unit);
      detail = { massKg: value, distanceM: 40 };
    } else {
      if (args.value == null) throw new ToolFailure(`${def.name}: give the result in \`value\` (${def.unit}).`);
      value = args.value;
      if (def.unit === "reps" && !Number.isInteger(value)) throw new ToolFailure(`${def.name}: reps must be a whole number.`);
    }
    if (!(value > 0)) throw new ToolFailure("The result must be greater than zero.");
    const result: BenchmarkResult = {
      ...meta(ctx.now),
      benchmarkId: def.id,
      value,
      detail,
      testedAt,
      bodyMassKg: Math.round(currentBodyMassKg(data, testedAt) * 100) / 100,
      ...(args.notes ? { notes: args.notes } : {}),
    };
    await ctx.write({ benchmarkResults: [result] }, "log_benchmark", [{ collection: "benchmarkResults", id: result.id }]);
    const shown = benchmarkDisplay(def, value, unit);
    const percentile = benchmarkPercentileFor(data, result, ctx.now);
    return {
      structured: { resultId: result.id, value: shown.value, unit: shown.unit, percentile },
      text:
        `Logged ${def.name}: ${shown.value} ${shown.unit}${detail?.reps && detail.massKg ? ` (estimated 1RM from ${fmtMass(detail.massKg, unit)} × ${detail.reps})` : ""}` +
        `${percentile != null ? `, ${ordinal(percentile)} percentile for age and sex` : ""}. Id ${result.id}.`,
    };
  },
});

// ───────────────────────────── log_body_metric ─────────────────────────────

export const logBodyMetric = defineTool({
  name: "log_body_metric",
  title: "Log a body metric",
  description:
    "Save a body measurement for a day: weight (in the weight unit), body_fat (%), waist (cm, or inches when `unit` is lb), " +
    "resting_hr (bpm), hrv (ms), sleep (hours), sleep_quality (1 poor, 2 fair, 3 good, 4 great; needs that day's sleep hours to count), steps. The latest weight becomes the user's current bodyweight for scoring.",
  kind: "write",
  annotations: WRITE,
  input: {
    kind: z.enum(["weight", "body_fat", "waist", "resting_hr", "hrv", "sleep", "sleep_quality", "steps"]),
    value: z.number().min(0).max(1_000_000),
    day: dayInput.optional().describe("Day measured (YYYY-MM-DD, user's local date). Default: today in `timezone`."),
    timezone: timezoneInput,
    unit: unitInput.describe("Weight unit for `weight` (and inches vs cm for `waist`: lb → inches). Defaults to the user's setting."),
  },
  output: { metricId: z.string(), kind: z.string(), day: z.string(), storedValue: z.number(), storedUnit: z.string() },
  async run(args, ctx) {
    const { mass: unit } = await ctx.units({ mass: args.unit });
    const day = args.day ?? todayIn(ctx.now, args.timezone);
    if (day > latestDay(ctx.now, args.timezone)) throw new ToolFailure("That day is in the future.");
    let value = args.value;
    let storedUnit = "";
    const range = (min: number, max: number, label: string) => {
      if (value < min || value > max) throw new ToolFailure(`${label} should be between ${min} and ${max}.`);
    };
    switch (args.kind) {
      case "weight":
        value = massToKg(args.value, unit);
        storedUnit = "kg";
        range(20, 400, "Weight in kg");
        break;
      case "waist":
        value = unit === "lb" ? Math.round(args.value * 2.54 * 10) / 10 : args.value;
        storedUnit = "cm";
        range(30, 300, "Waist in cm");
        break;
      case "body_fat":
        storedUnit = "%";
        range(2, 75, "Body fat");
        break;
      case "resting_hr":
        storedUnit = "bpm";
        range(25, 150, "Resting heart rate");
        break;
      case "hrv":
        storedUnit = "ms";
        range(1, 400, "HRV");
        break;
      case "sleep":
        storedUnit = "h";
        range(0, 24, "Sleep hours");
        break;
      case "sleep_quality":
        storedUnit = "of 4";
        value = Math.round(value);
        range(1, 4, "Sleep quality");
        break;
      case "steps":
        storedUnit = "steps";
        value = Math.round(value);
        range(0, 200_000, "Steps");
        break;
    }
    const metric: BodyMetric = { ...meta(ctx.now), day, kind: args.kind, value, source: "manual" };
    await ctx.write({ bodyMetrics: [metric] }, "log_body_metric", [{ collection: "bodyMetrics", id: metric.id }]);
    const shown = args.kind === "weight" ? `${args.value} ${unit}` : args.kind === "waist" ? `${args.value} ${unit === "lb" ? "in" : "cm"}` : `${value} ${storedUnit}`;
    return {
      structured: { metricId: metric.id, kind: args.kind, day, storedValue: value, storedUnit },
      text: `Logged ${args.kind.replace("_", " ")} ${shown} for ${day}. Id ${metric.id}.`,
    };
  },
});

// ───────────────────────────── set_exercise_preference ─────────────────────────────

export const setExercisePreference = defineTool({
  name: "set_exercise_preference",
  title: "Favourite, avoid or annotate an exercise",
  description:
    "Mark an exercise as a favourite (Credo then prefers it whenever it picks exercises), as \"don't recommend\" (never chosen " +
    "automatically, still loggable), or set a personal note. Only the fields you pass change; favourite and avoid cannot both be true. " +
    "Pass note: null to clear the note.",
  kind: "write",
  annotations: { destructiveHint: false, idempotentHint: true },
  input: {
    exercise_id: z.string().min(1).max(128),
    favorite: z.boolean().optional(),
    avoid: z.boolean().optional().describe("\"Don't recommend\"."),
    note: z.string().max(500).nullable().optional().describe("Personal note, e.g. \"narrow grip\"; null clears it."),
  },
  output: { exerciseId: z.string(), favorite: z.boolean(), avoid: z.boolean(), note: z.string().nullable() },
  async run(args, ctx) {
    const data = await ctx.data();
    const def = requireExercise(args.exercise_id, data.customExercises);
    if (args.favorite === undefined && args.avoid === undefined && args.note === undefined) {
      throw new ToolFailure("Pass at least one of favorite, avoid or note.");
    }
    const existing = data.exerciseSettings.find((s) => s.id === def.id);
    const live = existing && isLive(existing) ? existing : undefined;
    let favorite = args.favorite ?? live?.favorite ?? false;
    let avoid = args.avoid ?? live?.avoid ?? false;
    if (args.favorite === true && args.avoid === true) throw new ToolFailure("An exercise cannot be both a favourite and avoided.");
    // Setting one switches the other off, as in the app.
    if (args.favorite === true) avoid = false;
    if (args.avoid === true) favorite = false;
    const note = args.note === undefined ? (live?.note ?? null) : args.note?.trim() || null;
    const setting: ExerciseSetting = {
      id: def.id,
      createdAt: existing?.createdAt ?? ctx.now,
      updatedAt: Math.max(ctx.now, (existing?.updatedAt ?? 0) + 1),
      deletedAt: null,
      favorite,
      avoid,
      note,
    };
    await ctx.write({ exerciseSettings: [setting] }, "set_exercise_preference");
    const state = favorite ? "a favourite" : avoid ? "marked don't recommend" : "neither favourite nor avoided";
    return {
      structured: { exerciseId: def.id, favorite, avoid, note },
      text: `${def.name} is now ${state}${note ? `; note: "${note}"` : ""}.`,
    };
  },
});

// ───────────────────────────── programs ─────────────────────────────

export const setActiveProgram = defineTool({
  name: "set_active_program",
  title: "Start a program",
  description:
    "Make a program the active one, so Today and get_program follow it. Pass one of the user's program ids, or a library template id " +
    "from list_programs (Credo copies the template into the user's programs). Starting a different program begins at week 1, day 1; " +
    "re-activating the current one changes nothing.",
  kind: "write",
  annotations: { destructiveHint: false, idempotentHint: true },
  input: { program_id: z.string().min(1).max(200).describe("A user program id or a library template id.") },
  output: { programId: z.string(), name: z.string(), created: z.boolean() },
  async run(args, ctx) {
    const data = await ctx.data();
    let program: Program | undefined = data.programs.find((p) => isLive(p) && p.id === args.program_id);
    let created = false;
    if (!program) {
      const template = getProgramTemplate(args.program_id);
      if (!template) {
        throw new ToolFailure(
          `No program "${args.program_id.slice(0, 80)}". Library ids: ${PROGRAM_TEMPLATES.map((t) => t.id).join(", ")}; or use one of the user's programs from list_programs.`,
        );
      }
      program = instantiateProgram(template, ctx.now, { id: randomUUID() });
      created = true;
    }
    const current = data.programState;
    if (!created && current?.activeProgramId === program.id) {
      return { structured: { programId: program.id, name: program.name, created }, text: `${program.name} is already the active program.` };
    }
    const state: ProgramState = {
      id: SINGLETON_ID,
      createdAt: current?.createdAt ?? ctx.now,
      updatedAt: Math.max(ctx.now, (current?.updatedAt ?? 0) + 1),
      deletedAt: null,
      activeProgramId: program.id,
      startedAt: ctx.now,
      week: 1,
      nextDayIndex: 0,
    };
    await ctx.write(
      { ...(created ? { programs: [program] } : {}), programState: [state] },
      "set_active_program",
      created ? [{ collection: "programs", id: program.id }] : [],
    );
    return {
      structured: { programId: program.id, name: program.name, created },
      text: `${program.name} is now the active program (week 1, ${program.days[0]?.label ?? "day 1"} next).${created ? ` Copied from the library as ${program.id}.` : ""}`,
    };
  },
});

const programExerciseInput = z.strictObject({
  exercise_id: z.string().min(1).max(128),
  sets: z.number().int().min(1).max(10),
  rep_min: z.number().int().min(1).max(600).describe("Reps, or seconds for timed exercises, or metres for carries."),
  rep_max: z.number().int().min(1).max(600),
  rest_s: z.number().int().min(0).max(600).optional().describe("Rest between sets. Default: the exercise's default."),
  superset_group: z.string().max(8).optional().describe("Exercises in a day with the same label are done as a superset."),
  notes: z.string().max(300).optional(),
});

export const createProgram = defineTool({
  name: "create_program",
  title: "Create a program",
  description:
    "Create a custom training program: 1–7 days, each with 1–15 exercises (by id, with sets, rep range and rest). Unknown exercise " +
    "ids are rejected with suggestions — use search_exercises first. Optionally make it the active program. Credo's engine still " +
    "chooses the weights each session from the user's history.",
  kind: "write",
  annotations: WRITE,
  input: {
    name: z.string().trim().min(1).max(80),
    summary: z.string().max(300).optional(),
    goal: z.enum(["longevity", "build_muscle", "increase_strength", "get_lean", "general_fitness", "hyrox"]).optional().describe("Default: the user's goal."),
    difficulty: z.enum(["beginner", "intermediate", "advanced"]).optional().describe("Default: the user's experience."),
    days: z
      .array(z.strictObject({ label: z.string().trim().min(1).max(60), exercises: z.array(programExerciseInput).min(1).max(15) }))
      .min(1)
      .max(7),
    progression: z.enum(["linear", "double", "undulating"]).optional().describe("Default double progression."),
    block_weeks: z.number().int().min(0).max(12).optional().describe("Weeks before a deload week (0 = none). Default 4."),
    activate: z.boolean().optional().describe("Make it the active program now (default false)."),
  },
  output: { programId: z.string(), name: z.string(), active: z.boolean() },
  async run(args, ctx) {
    const data = await ctx.data();
    const id = randomUUID();
    const days = args.days.map((d, i) => {
      const focus = new Set<MuscleGroup>();
      const exercises = d.exercises.map((e) => {
        const def = requireExercise(e.exercise_id, data.customExercises);
        if (e.rep_min > e.rep_max) throw new ToolFailure(`${d.label} → ${def.name}: rep_min is above rep_max.`);
        def.primaryMuscles.forEach((m) => focus.add(m));
        return {
          exerciseId: def.id,
          sets: e.sets,
          repMin: e.rep_min,
          repMax: e.rep_max,
          restS: e.rest_s ?? def.defaults.restS,
          supersetGroup: e.superset_group ?? null,
          ...(e.notes ? { notes: e.notes } : {}),
        };
      });
      return { id: `${id}:day-${i + 1}`, label: d.label, focus: [...focus].slice(0, 6), exercises };
    });
    const program: Program = {
      ...meta(ctx.now),
      id,
      name: args.name,
      summary: args.summary ?? `${days.length}-day custom program`,
      source: "custom",
      libraryId: null,
      goal: args.goal ?? data.profile?.goal ?? "general_fitness",
      difficulty: args.difficulty ?? data.profile?.experience ?? "beginner",
      daysPerWeek: days.length,
      days,
      progression: args.progression ?? "double",
      blockWeeks: args.block_weeks ?? 4,
    };
    const changes: { programs: Program[]; programState?: ProgramState[] } = { programs: [program] };
    if (args.activate) {
      const current = data.programState;
      changes.programState = [
        {
          id: SINGLETON_ID,
          createdAt: current?.createdAt ?? ctx.now,
          updatedAt: Math.max(ctx.now, (current?.updatedAt ?? 0) + 1),
          deletedAt: null,
          activeProgramId: id,
          startedAt: ctx.now,
          week: 1,
          nextDayIndex: 0,
        },
      ];
    }
    await ctx.write(changes, "create_program", [{ collection: "programs", id }]);
    return {
      structured: { programId: id, name: program.name, active: !!args.activate },
      text: `Created "${program.name}" (${days.length} days: ${days.map((d) => d.label).join(", ")}), id ${id}.${args.activate ? " It is now the active program." : ""}`,
    };
  },
});

// ───────────────────────────── import_history ─────────────────────────────

/** Records per `import_history` call; larger histories go in several calls. */
export const IMPORT_MAX_RECORDS = 100;
const IMPORTABLE = ["customExercises", "workouts", "cardioSessions"] as const satisfies readonly CollectionName[];

const recordsInput = (what: string) =>
  z.array(z.record(z.string(), z.unknown())).max(IMPORT_MAX_RECORDS).optional().describe(what);

export const importHistory = defineTool({
  name: "import_history",
  title: "Import past training",
  description:
    "Add past training from another app: completed workouts, cardio sessions and the custom exercises they use, as records in Credo's " +
    `export format (SI units, times in epoch ms). At most ${IMPORT_MAX_RECORDS} records per call; send custom exercises before or with the ` +
    "workouts that use them. Only adds: a record whose id is already in the account, even a deleted one, is left as it is, so a call can " +
    "be repeated safely. If any record is invalid, nothing is saved. For a single new session use log_workout or log_cardio_session. " +
    "Confirm with the user first.",
  kind: "write",
  annotations: { destructiveHint: false, idempotentHint: true },
  input: {
    custom_exercises: recordsInput("CustomExercise records: { id, createdAt, updatedAt, definition }."),
    workouts: recordsInput("Workout records with status \"completed\"."),
    cardio_sessions: recordsInput("CardioSession records."),
  },
  output: { added: z.record(z.string(), z.number()), alreadyThere: z.number() },
  async run(args, ctx) {
    let incoming: ChangeSet;
    try {
      incoming = validateChangeSet(
        { customExercises: args.custom_exercises ?? [], workouts: args.workouts ?? [], cardioSessions: args.cardio_sessions ?? [] },
        IMPORT_MAX_RECORDS,
      );
    } catch (error) {
      if (error instanceof RecordValidationError) {
        const { collection, index, path, message } = error.issue;
        throw new ToolFailure(`Nothing was saved. ${collection}[${index}] is not valid (${path.join(".") || "record"}: ${message}).`);
      }
      throw new ToolFailure(`Nothing was saved. ${error instanceof Error ? error.message : "The records could not be read."}`);
    }
    const customs = incoming.customExercises ?? [];
    const workouts = incoming.workouts ?? [];
    const cardio = incoming.cardioSessions ?? [];
    if (customs.length + workouts.length + cardio.length === 0) throw new ToolFailure("Give at least one record to import.");

    if ([...customs, ...workouts, ...cardio].some((r) => !isLive(r))) throw new ToolFailure("Nothing was saved. Deleted records can't be imported.");
    for (const c of customs) {
      if (c.definition.id !== c.id) throw new ToolFailure(`Nothing was saved. ${c.definition.name}: the record and its definition need the same id.`);
      if (getExercise(c.id)) throw new ToolFailure(`Nothing was saved. "${c.id}" is one of Credo's own exercises.`);
    }
    if (workouts.some((w) => w.status !== "completed")) throw new ToolFailure("Nothing was saved. Only completed workouts can be imported.");
    if ([...workouts, ...cardio].some((r) => r.startedAt > ctx.now)) throw new ToolFailure("Nothing was saved. A session starts in the future.");
    const known = [...(await ctx.data()).customExercises, ...customs];
    for (const w of workouts) for (const e of w.exercises) requireExercise(e.exerciseId, known);

    const refs: RecordRef[] = IMPORTABLE.flatMap((collection) =>
      (incoming[collection] ?? []).map((r) => ({ collection, id: r.id, updatedAt: r.updatedAt })),
    );
    const stored = await readRefs(requireDb(), ctx.userId, refs);
    const taken = new Set(IMPORTABLE.flatMap((c) => (stored[c] ?? []).map((r) => `${c}/${r.id}`)));
    const fresh = <T extends { id: string }>(collection: CollectionName, list: T[]) => list.filter((r) => !taken.has(`${collection}/${r.id}`));
    const add = {
      customExercises: fresh("customExercises", customs),
      workouts: fresh("workouts", workouts),
      cardioSessions: fresh("cardioSessions", cardio),
    };
    const created = refs.filter((r) => !taken.has(`${r.collection}/${r.id}`)).map(({ collection, id }) => ({ collection, id }));
    if (created.length > 0) await ctx.write(add, "import_history", created);

    const added = { customExercises: add.customExercises.length, workouts: add.workouts.length, cardioSessions: add.cardioSessions.length };
    const alreadyThere = refs.length - created.length;
    return {
      structured: { added, alreadyThere },
      text:
        `Added ${added.workouts} workouts, ${added.cardioSessions} cardio sessions and ${added.customExercises} custom exercises` +
        `${alreadyThere ? `; ${alreadyThere} were already there` : ""}. They reach the user's devices on their next sync.`,
    };
  },
});

// ───────────────────────────── delete_record ─────────────────────────────

const DELETABLE = ["workouts", "cardioSessions", "proteinEntries", "benchmarkResults", "bodyMetrics", "programs"] as const satisfies readonly CollectionName[];

export const deleteRecord = defineTool({
  name: "delete_record",
  title: "Undo something logged through Claude",
  description:
    "Delete a record that was created through this MCP connection (any Credo MCP connection of this user) in the last 24 hours — " +
    "to undo a mistake. Records logged in the app, or older than 24 hours, cannot be deleted here; the user can do that in Credo. " +
    "Kinds: workouts, cardioSessions, proteinEntries, benchmarkResults, bodyMetrics, programs. Confirm with the user first.",
  kind: "write",
  annotations: { destructiveHint: true, idempotentHint: true },
  input: {
    kind: z.enum(DELETABLE).describe("Which collection the record is in."),
    id: z.string().min(1).max(128).describe("The id returned when it was logged."),
  },
  output: { deleted: z.boolean(), kind: z.string(), id: z.string() },
  async run(args, ctx) {
    const data = await ctx.data();
    if (!(await ctx.isRecentMcpWrite(args.kind, args.id))) {
      throw new ToolFailure(
        `Credo can only delete records created through Claude in the last ${DELETE_WINDOW_MS / 3_600_000} hours, and ${args.kind}/${args.id.slice(0, 80)} is not one. ` +
          "The user can delete it in the Credo app.",
      );
    }
    const list = data[args.kind] as Array<{ id: string; updatedAt: number; deletedAt?: number | null }>;
    const record = list.find((r) => r.id === args.id);
    if (!record) {
      return { structured: { deleted: false, kind: args.kind, id: args.id }, text: "That record is already deleted." };
    }
    if (args.kind === "programs" && data.programState?.activeProgramId === args.id) {
      throw new ToolFailure("That program is active. Start another program with set_active_program first.");
    }
    const deleted = { ...record, deletedAt: ctx.now, updatedAt: Math.max(ctx.now, record.updatedAt + 1) };
    await ctx.write({ [args.kind]: [deleted] } as never, "delete_record");
    return { structured: { deleted: true, kind: args.kind, id: args.id }, text: `Deleted ${args.kind}/${args.id}. Devices drop it on their next sync.` };
  },
});

export const WRITE_TOOLS = [
  logWorkout,
  logCardioSession,
  logProtein,
  logBenchmark,
  logBodyMetric,
  setExercisePreference,
  setActiveProgram,
  createProgram,
  importHistory,
  deleteRecord,
];
