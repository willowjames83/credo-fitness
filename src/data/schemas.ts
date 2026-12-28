// First: no `eval` probe in the browser under the CSP (see the file).
import "@/lib/zod-config";
import { z } from "zod";
import {
  COLLECTION_NAMES,
  SINGLETON_ID,
  type CollectionName,
  type Collections,
} from "@/domain/types";

/**
 * Zod schemas for every synced collection, mirroring `src/domain/types.ts` field for field.
 * Used by the sync endpoint (server) and by the sync client to check records before pushing.
 *
 * - Objects are strict: an unknown key is an error, so nothing outside the contract is stored.
 * - Bounds are generous sanity limits (string lengths, array sizes, numeric ranges), not product
 *   rules. They exist to stop junk and abuse, so keep them wide.
 * - `schemas.test.ts` asserts at the type level that each schema's output equals its type: adding
 *   a field to `types.ts` without adding it here fails `npm run check`.
 */

// ───────────────────────────── primitives ─────────────────────────────

/** 2100-01-01. Timestamps are epoch ms. */
const MAX_TIMESTAMP = 4_102_444_800_000;
const DAY_S = 86_400;

const id = z.string().min(1).max(128);
const timestamp = z.number().min(0).max(MAX_TIMESTAMP);
const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");
const shortText = z.string().max(200);
const note = z.string().max(5_000);
const kg = z.number().min(0).max(2_000);
const count = (max: number) => z.number().int().min(0).max(max);
const seconds = z.number().min(0).max(7 * DAY_S);
const metres = z.number().min(0).max(1_000_000);

const syncMeta = {
  id,
  createdAt: timestamp,
  updatedAt: timestamp,
  deletedAt: timestamp.nullish(),
};

const sex = z.enum(["male", "female"]);
const experience = z.enum(["beginner", "intermediate", "advanced"]);
const goal = z.enum(["longevity", "build_muscle", "increase_strength", "get_lean", "general_fitness", "hyrox"]);
const muscleGroup = z.enum([
  "chest",
  "back",
  "shoulders",
  "biceps",
  "triceps",
  "forearms",
  "traps",
  "core",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
]);
const equipment = z.enum([
  "barbell",
  "dumbbell",
  "kettlebell",
  "cable",
  "machine",
  "bodyweight",
  "bands",
  "pull_up_bar",
  "bench",
  "rack",
  "trap_bar",
  "medicine_ball",
  "rower",
  "bike",
  "ski_erg",
  "sled",
]);
const movementPattern = z.enum([
  "push",
  "pull",
  "hinge",
  "squat",
  "lunge",
  "carry",
  "core",
  "power",
  "isolation",
  "cardio",
]);
const exerciseRole = z.enum(["primer", "power", "main", "secondary", "accessory", "core", "carry", "metcon"]);
const progressionMode = z.enum(["linear", "double", "top_set", "reps_to_load", "time_distance"]);
const trackingMode = z.enum(["weight_reps", "bodyweight_reps", "duration", "carry"]);
const benchmarkId = z.enum([
  "hex_bar_deadlift",
  "back_squat",
  "bench_press",
  "pull_ups",
  "push_ups",
  "dead_hang",
  "farmer_carry",
  "plank",
  "row_1000m",
  "norwegian_4x4",
  "vo2max",
  "single_leg_balance",
  "wall_sit",
]);

const prescription = z.strictObject({
  sets: count(50),
  repMin: count(10_000),
  repMax: count(10_000),
  restS: z.number().min(0).max(3_600),
});

// ───────────────────────────── catalogue shape (custom exercises) ─────────────────────────────

export const exerciseDefinitionSchema = z.strictObject({
  id,
  name: z.string().min(1).max(120),
  aliases: z.array(z.string().max(120)).max(20).optional(),
  primaryMuscles: z.array(muscleGroup).max(12),
  secondaryMuscles: z.array(muscleGroup).max(12),
  equipment: z.array(equipment).max(16),
  pattern: movementPattern,
  compound: z.boolean(),
  staple: z.boolean().optional(),
  difficulty: experience,
  tracking: trackingMode,
  perSide: z.boolean(),
  bodyweightMultiplier: z.number().min(0).max(20),
  incrementKg: z.number().min(0).max(100),
  defaults: prescription,
  cues: z.array(z.string().max(500)).max(20),
  mistakes: z.array(z.string().max(500)).max(20).optional(),
  videoUrl: z.string().max(500).optional(),
  tags: z
    .array(z.enum(["mcgill", "unilateral", "anti_rotation", "grip", "balance", "power"]))
    .max(6)
    .optional(),
  ladder: z.array(id).max(20).optional(),
});

// ───────────────────────────── collections ─────────────────────────────

export const profileSchema = z.strictObject({
  ...syncMeta,
  name: z.string().max(100),
  birthYear: z.number().int().min(1900).max(2100),
  sex,
  heightCm: z.number().min(30).max(300).nullish(),
  massKg: z.number().min(1).max(700),
  experience,
  goal,
  units: z.strictObject({ mass: z.enum(["lb", "kg"]), distance: z.enum(["mi", "km"]) }),
  onboardedAt: timestamp.nullish(),
});

export const preferencesSchema = z.strictObject({
  ...syncMeta,
  daysPerWeek: z.literal([2, 3, 4, 5, 6]),
  sessionMinutes: z.literal([30, 45, 60, 75, 90]),
  enableSupersets: z.boolean(),
  supersetStyle: z.enum(["none", "some", "mostly"]).nullish(),
  split: z.enum(["auto", "full_body", "upper_lower", "push_pull", "push_pull_legs"]).nullish(),
  emphasis: z.enum(["strength", "hypertrophy", "balanced"]).nullish(),
  repRange: z.enum(["4-6", "7-12", "8-15"]).nullish(),
  raceSessions: z.enum(["mixed", "strength", "metcon"]).nullish(),
  metconRunM: z.literal([0, 500, 1000]).nullish(),
  variety: z.enum(["low", "medium", "high"]),
  focusMuscles: z.array(muscleGroup).max(12),
  excludeMuscles: z.array(muscleGroup).max(12),
  activeGymProfileId: id.nullish(),
  defaultRestS: z.number().min(0).max(3_600).nullish(),
  autoStartRestTimer: z.boolean(),
  zone2TargetMinPerWeek: z.number().min(0).max(5_000),
  maxHrOverride: z.number().min(60).max(260).nullish(),
  proteinTargetG: z.number().min(0).max(1_000).nullish(),
  warmupBeforeWorkout: z.boolean(),
  scoring: z
    .partialRecord(z.enum(["strength", "cardio", "stability", "nutrition", "sleep", "mind", "steps", "alcohol"]), z.enum(["off", "low", "medium", "high"]))
    .nullish(),
  stepsTarget: z.number().min(1_000).max(100_000).nullish(),
  alcoholWeeklyLimit: z.number().min(0).max(50).nullish(),
  mindDaysTarget: z.number().min(1).max(7).nullish(),
  strengthDaysTarget: z.number().min(1).max(7).nullish(),
  stabilitySessionsTarget: z.number().min(1).max(14).nullish(),
  sleepTargetH: z.number().min(4).max(12).nullish(),
});

export const gymProfileSchema = z.strictObject({
  ...syncMeta,
  name: z.string().max(100),
  location: z.enum(["home", "commercial_gym", "outdoor"]),
  equipment: z.array(equipment).max(16),
});

const programExerciseSchema = z.strictObject({
  exerciseId: id,
  sets: count(50),
  repMin: count(10_000),
  repMax: count(10_000),
  restS: z.number().min(0).max(3_600),
  supersetGroup: z.string().max(32).nullish(),
  optional: z.boolean().optional(),
  notes: note.optional(),
  rationale: z.string().max(500).nullish(),
  role: exerciseRole.nullish(),
  progression: progressionMode.nullish(),
  targetRir: z.number().min(0).max(10).nullish(),
});

const programDaySchema = z.strictObject({
  id,
  label: z.string().max(100),
  focus: z.array(muscleGroup).max(12),
  exercises: z.array(programExerciseSchema).max(50),
});

export const programSchema = z.strictObject({
  ...syncMeta,
  name: z.string().max(120),
  summary: z.string().max(1_000),
  description: note.optional(),
  source: z.enum(["library", "adaptive", "ai", "custom"]),
  libraryId: id.nullish(),
  goal,
  difficulty: experience,
  daysPerWeek: count(14),
  days: z.array(programDaySchema).max(14),
  progression: z.enum(["linear", "double", "undulating"]),
  blockWeeks: count(52),
});

export const programStateSchema = z.strictObject({
  ...syncMeta,
  activeProgramId: id.nullable(),
  startedAt: timestamp.nullable(),
  week: count(1_000),
  nextDayIndex: count(100),
});

const workoutSetSchema = z.strictObject({
  id,
  kind: z.enum(["warmup", "working"]),
  massKg: kg,
  reps: count(10_000).nullish(),
  durationS: seconds.nullish(),
  distanceM: metres.nullish(),
  rir: z.number().min(0).max(10).nullish(),
  targetReps: count(10_000).nullish(),
  targetRir: z.number().min(0).max(10).nullish(),
  completedAt: timestamp.nullish(),
});

const workoutExerciseSchema = z.strictObject({
  id,
  exerciseId: id,
  target: prescription,
  recommendedKg: kg.nullish(),
  rationale: z.string().max(1_000).nullish(),
  rationaleShort: z.string().max(200).nullish(),
  supersetGroup: z.string().max(32).nullish(),
  sets: z.array(workoutSetSchema).max(100),
  rir: z.number().min(0).max(10).nullish(),
  notes: note.optional(),
  skipped: z.boolean().optional(),
  role: exerciseRole.nullish(),
  progression: progressionMode.nullish(),
});

export const workoutSchema = z.strictObject({
  ...syncMeta,
  status: z.enum(["active", "completed"]),
  kind: z.enum(["strength", "benchmark"]),
  name: shortText,
  startedAt: timestamp,
  endedAt: timestamp.nullish(),
  programId: id.nullish(),
  programDayId: id.nullish(),
  programWeek: count(1_000).nullish(),
  gymProfileId: id.nullish(),
  bodyMassKg: z.number().min(0).max(700),
  warmupDone: z.boolean(),
  readiness: z.enum(["great", "normal", "low"]).nullish(),
  isDeload: z.boolean().nullish(),
  exercises: z.array(workoutExerciseSchema).max(100),
  notes: note.optional(),
});

export const customExerciseSchema = z.strictObject({
  ...syncMeta,
  definition: exerciseDefinitionSchema,
});

export const exerciseSettingSchema = z.strictObject({
  ...syncMeta,
  favorite: z.boolean(),
  avoid: z.boolean(),
  note: note.nullish(),
});

const zoneS = seconds;

export const cardioSessionSchema = z.strictObject({
  ...syncMeta,
  type: z.enum(["run", "walk", "hike", "cycle", "row", "swim", "elliptical", "stairs", "ruck", "other"]),
  protocol: z.enum(["zone2", "norwegian_4x4", "intervals", "tempo", "free"]),
  startedAt: timestamp,
  durationS: seconds,
  distanceM: metres.nullish(),
  avgHr: z.number().min(0).max(300).nullish(),
  maxHr: z.number().min(0).max(300).nullish(),
  calories: z.number().min(0).max(100_000).nullish(),
  zoneSeconds: z.tuple([zoneS, zoneS, zoneS, zoneS, zoneS]).nullish(),
  rpe: z.number().min(0).max(10).nullish(),
  avgWatts: z.number().min(0).max(3_000).nullish(),
  notes: note.optional(),
  source: z.enum(["manual", "timer", "import"]),
});

export const mobilitySessionSchema = z.strictObject({
  ...syncMeta,
  kind: z.enum(["warmup", "mobility", "stretch", "foam_roll", "yoga", "balance"]),
  startedAt: timestamp,
  durationS: seconds,
  routineName: shortText.nullish(),
  drillIds: z.array(id).max(200),
  workoutId: id.nullish(),
  notes: note.optional(),
});

export const benchmarkResultSchema = z.strictObject({
  ...syncMeta,
  benchmarkId,
  value: z.number().min(0).max(1_000_000),
  detail: z
    .strictObject({
      massKg: kg.optional(),
      reps: count(10_000).optional(),
      distanceM: metres.optional(),
    })
    .nullish(),
  testedAt: timestamp,
  bodyMassKg: z.number().min(0).max(700),
  notes: note.optional(),
});

export const proteinEntrySchema = z.strictObject({
  ...syncMeta,
  day: dayKey,
  loggedAt: timestamp,
  grams: z.number().min(0).max(1_000),
  label: shortText.nullish(),
  sourceId: id.nullish(),
});

export const proteinPresetSchema = z.strictObject({
  ...syncMeta,
  name: z.string().max(100),
  grams: z.number().min(0).max(1_000),
  sortOrder: z.number().min(-1_000_000).max(1_000_000).nullish(),
});

export const bodyMetricSchema = z.strictObject({
  ...syncMeta,
  day: dayKey,
  kind: z.enum(["weight", "body_fat", "waist", "resting_hr", "hrv", "sleep", "sleep_quality", "steps", "alcohol", "meditation", "journal"]),
  value: z.number().min(0).max(10_000_000),
  source: z.enum(["manual", "import"]),
});

export const coachMessageSchema = z.strictObject({
  ...syncMeta,
  threadId: id,
  role: z.enum(["user", "assistant"]),
  content: z.string().max(100_000),
});

const singleton = <T extends z.ZodType<{ id: string }>>(schema: T) =>
  schema.refine((r) => r.id === SINGLETON_ID, {
    message: `singleton id must be "${SINGLETON_ID}"`,
    path: ["id"],
  });

/** Schema per collection. Singletons (`profile`, `preferences`, `programState`) require `id: "me"`. */
export const collectionSchemas = {
  profile: singleton(profileSchema),
  preferences: singleton(preferencesSchema),
  gymProfiles: gymProfileSchema,
  programs: programSchema,
  programState: singleton(programStateSchema),
  workouts: workoutSchema,
  customExercises: customExerciseSchema,
  exerciseSettings: exerciseSettingSchema,
  cardioSessions: cardioSessionSchema,
  mobilitySessions: mobilitySessionSchema,
  benchmarkResults: benchmarkResultSchema,
  proteinEntries: proteinEntrySchema,
  proteinPresets: proteinPresetSchema,
  bodyMetrics: bodyMetricSchema,
  coachMessages: coachMessageSchema,
} satisfies { [K in CollectionName]: z.ZodType<Collections[K]> };

export type CollectionSchemas = typeof collectionSchemas;

export function isCollectionName(name: string): name is CollectionName {
  return (COLLECTION_NAMES as readonly string[]).includes(name);
}

/** Where and why a record failed validation. `path` is relative to the record. */
export interface RecordIssue {
  collection: CollectionName;
  /** The record's id when it has a readable one. */
  id: string | null;
  /** Index of the record in its collection's array. */
  index: number;
  path: (string | number)[];
  message: string;
}

/** Validate one record. Returns the parsed record or the first issue. */
export function validateRecord<C extends CollectionName>(
  collection: C,
  record: unknown,
  index = 0,
): { ok: true; record: Collections[C] } | { ok: false; issue: RecordIssue } {
  const result = collectionSchemas[collection].safeParse(record);
  if (result.success) return { ok: true, record: result.data as Collections[C] };
  const first = result.error.issues[0];
  const rawId = (record as { id?: unknown } | null)?.id;
  return {
    ok: false,
    issue: {
      collection,
      id: typeof rawId === "string" ? rawId.slice(0, 128) : null,
      index,
      path: (first?.path ?? []).map((p) => (typeof p === "symbol" ? String(p) : p)),
      message: first?.message ?? "invalid record",
    },
  };
}
