import { z } from "zod";
import { SHARE_LIMITS, SHARE_SNAPSHOT_VERSION, type ProgramShareSnapshot, type WorkoutShareSnapshot } from "@/domain/coach";

/**
 * Validation for share snapshots. A snapshot is untrusted input that will be rendered on a public
 * page, so every string is bounded and every object is strict. React escapes everything on
 * render; nothing here is ever treated as HTML.
 */

const MAX_TS = 4_102_444_800_000;
const name = z.string().trim().min(1).max(SHARE_LIMITS.name);
const text = z.string().max(SHARE_LIMITS.text);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const kg = z.number().min(0).max(5_000);
const units = z.strictObject({ mass: z.enum(["lb", "kg"]), distance: z.enum(["mi", "km"]) });
const muscle = z.enum([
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

export const workoutSnapshotSchema = z.strictObject({
  kind: z.literal("workout"),
  v: z.literal(SHARE_SNAPSHOT_VERSION),
  name,
  date: day,
  startedAt: z.number().min(0).max(MAX_TS),
  durationS: z.number().min(0).max(7 * 86_400).nullable(),
  volumeKg: z.number().min(0).max(10_000_000),
  sets: z.number().int().min(0).max(10_000),
  prCount: z.number().int().min(0).max(1_000),
  units,
  exercises: z
    .array(
      z.strictObject({
        name,
        sets: z.number().int().min(0).max(100),
        best: z
          .strictObject({
            massKg: kg,
            reps: z.number().int().min(0).max(10_000).nullable(),
            durationS: z.number().min(0).max(100_000).nullable(),
            distanceM: z.number().min(0).max(1_000_000).nullable(),
          })
          .nullable(),
        pr: z.boolean(),
      }),
    )
    .max(SHARE_LIMITS.exercises),
  prs: z
    .array(z.strictObject({ exercise: name, massKg: kg, reps: z.number().int().min(0).max(10_000), e1rmKg: kg, kind: z.literal("reps").optional() }))
    .max(SHARE_LIMITS.prs),
}) satisfies z.ZodType<WorkoutShareSnapshot>;

export const programSnapshotSchema = z.strictObject({
  kind: z.literal("program"),
  v: z.literal(SHARE_SNAPSHOT_VERSION),
  name,
  summary: text,
  description: text,
  goal: z.enum(["longevity", "build_muscle", "increase_strength", "get_lean", "general_fitness", "hyrox"]),
  difficulty: z.enum(["beginner", "intermediate", "advanced"]),
  progression: z.enum(["linear", "double", "undulating"]),
  blockWeeks: z.number().int().min(0).max(52),
  units,
  days: z
    .array(
      z.strictObject({
        label: z.string().max(100),
        focus: z.array(muscle).max(12),
        exercises: z
          .array(
            z.strictObject({
              exerciseId: z.string().min(1).max(128),
              name,
              tracking: z.enum(["weight_reps", "bodyweight_reps", "duration", "carry"]),
              sets: z.number().int().min(1).max(50),
              repMin: z.number().int().min(0).max(10_000),
              repMax: z.number().int().min(0).max(10_000),
              restS: z.number().min(0).max(3_600),
              supersetGroup: z.string().max(32).nullable(),
              notes: z.string().max(500).nullable(),
            }),
          )
          .max(SHARE_LIMITS.dayExercises),
      }),
    )
    .min(1)
    .max(SHARE_LIMITS.days),
  omittedExercises: z.number().int().min(0).max(1_000),
}) satisfies z.ZodType<ProgramShareSnapshot>;

export const shareSnapshotSchema = z.discriminatedUnion("kind", [workoutSnapshotSchema, programSnapshotSchema]);

export const createShareSchema = z.strictObject({ snapshot: shareSnapshotSchema });

/** Bytes a create request may carry. */
export const SHARE_MAX_BODY_BYTES = 64_000;
