import { z } from "zod";
import { RACE_SESSIONS } from "@/domain";
import { COACH_CONTEXT_LIMITS as L, COACH_CONTEXT_VERSION, PLAN_FOCUSES, type CoachContext, type PlanRequest } from "@/domain/coach";

/**
 * Request bodies for the coach and plan routes. The coach context is built on the device and is
 * untrusted: it is validated here, size-capped, and only ever used as prompt text. Nothing in it
 * decides who the user is or what they may do.
 */

const MAX_TS = 4_102_444_800_000;
const ts = z.number().min(0).max(MAX_TS);
const name = z.string().max(L.name);
const text = z.string().max(L.text);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const kg = z.number().min(0).max(5_000);
const n = (max: number) => z.number().min(0).max(max);
/** The four pillars (the only ones a pillar can be "weakest" of). */
const pillar = z.enum(["strength", "cardio", "stability", "nutrition"]);
/** Every category the score can count: the pillars and the daily check-ins. */
const category = z.enum(["strength", "cardio", "stability", "nutrition", "sleep", "mind", "steps", "alcohol"]);

const setSummary = z.strictObject({
  massKg: kg,
  reps: n(10_000).nullable(),
  durationS: n(100_000).nullable(),
  distanceM: n(1_000_000).nullable(),
});

const volumeStatus = z.enum(["excluded", "below", "in", "above"]);
const sets = n(500);

/** This week's training volume, block position and preferences (`buildCoachContext(…, { training: true })`). */
const trainingSchema = z.strictObject({
  week: z.string().regex(/^\d{4}-W\d{2}$/),
  effort: text,
  preferences: z.strictObject({
    summary: text,
    split: z.enum(["auto", "full_body", "upper_lower", "push_pull", "push_pull_legs"]),
    daysPerWeek: n(7),
    sessionMinutes: n(240),
    emphasis: z.enum(["strength", "hypertrophy", "balanced"]),
    repRange: z.enum(["4-6", "7-12", "8-15"]),
    supersetStyle: z.enum(["none", "some", "mostly"]),
  }),
  block: z
    .strictObject({
      weekInBlock: z.union([n(52), z.literal("deload")]),
      blockNumber: n(1_000),
      blockWeeks: n(52),
      weeksUntilDeload: n(52),
      isDeload: z.boolean(),
      reason: z.enum(["scheduled", "regression", "readiness"]).nullable(),
      skipped: z.enum(["light_week", "low_volume", "layoff"]).nullable(),
      detail: text,
    })
    .nullable(),
  totals: z.strictObject({ planned: sets, logged: sets, remaining: sets, projected: sets }),
  muscles: z
    .array(
      z.strictObject({
        muscle: z.enum(["chest", "back", "shoulders", "biceps", "triceps", "forearms", "traps", "core", "quads", "hamstrings", "glutes", "calves"]),
        min: sets,
        max: sets,
        planned: sets,
        logged: sets,
        projected: sets,
        status: volumeStatus,
        projectedStatus: volumeStatus,
      }),
    )
    .max(L.muscles),
});

export const coachContextSchema = z.strictObject({
  v: z.literal(COACH_CONTEXT_VERSION),
  asOf: ts,
  today: day,
  units: z.strictObject({ mass: z.enum(["lb", "kg"]), distance: z.enum(["mi", "km"]) }),
  profile: z
    .strictObject({
      name,
      age: n(130),
      sex: z.enum(["male", "female"]),
      heightCm: n(300).nullable(),
      bodyMassKg: kg,
      experience: z.enum(["beginner", "intermediate", "advanced"]),
      goal: z.enum(["longevity", "build_muscle", "increase_strength", "get_lean", "general_fitness", "hyrox"]),
      demographic: name,
    })
    .nullable(),
  scores: z.strictObject({
    credo: n(100).nullable(),
    tier: name,
    weakest: pillar.nullable(),
    pillars: z
      .array(
        z.strictObject({
          pillar: category,
          // Percent of the Credo Score this category counts for (absent from older clients).
          share: n(100).optional(),
          score: n(100).nullable(),
          label: name,
          components: z
            .array(z.strictObject({ label: name, score: n(100), weight: n(100), detail: text.nullable() }))
            .max(L.components),
        }),
      )
      .max(8),
  }),
  strength: z.strictObject({
    subscores: z
      .array(z.strictObject({ label: name, score: n(100).nullable(), keyLift: name.nullable(), e1rmKg: kg.nullable() }))
      .max(L.subscores),
    keyLifts: z.array(z.strictObject({ name, e1rmKg: kg, at: ts })).max(L.keyLifts),
  }),
  prs: z
    .array(
      z.strictObject({
        exercise: name,
        e1rmKg: kg,
        previousE1rmKg: kg.nullable(),
        massKg: kg,
        reps: n(10_000),
        at: ts,
        kind: z.literal("reps").optional(),
        previousReps: n(10_000).nullable().optional(),
      }),
    )
    .max(L.prs),
  program: z
    .strictObject({
      name,
      source: z.enum(["library", "adaptive", "ai", "custom"]),
      daysPerWeek: n(14),
      week: n(1_000),
      blockWeeks: n(52),
      isDeload: z.boolean(),
      nextDay: z
        .strictObject({
          label: name,
          exercises: z
            .array(z.strictObject({ name, sets: n(50), repMin: n(10_000), repMax: n(10_000) }))
            .max(L.programDayExercises),
        })
        .nullable(),
    })
    .nullable(),
  workouts: z
    .array(
      z.strictObject({
        date: day,
        name,
        durationMin: n(10_000).nullable(),
        volumeKg: n(10_000_000),
        exercises: z
          .array(z.strictObject({ name, sets: n(100), best: setSummary.nullable() }))
          .max(L.exercisesPerWorkout),
      }),
    )
    .max(L.workouts),
  cardio: z.strictObject({
    maxHr: n(260).nullable(),
    zone2TargetMin: n(5_000),
    zone2ThisWeekMin: n(20_000),
    zone2Weekly: z.array(n(20_000)).max(L.zone2Weeks),
    recent: z
      .array(
        z.strictObject({
          date: day,
          type: z.enum(["run", "walk", "hike", "cycle", "row", "swim", "elliptical", "stairs", "ruck", "other"]),
          protocol: z.enum(["zone2", "norwegian_4x4", "intervals", "tempo", "free"]),
          durationMin: n(10_000),
          distanceM: n(1_000_000).nullable(),
          avgHr: n(300).nullable(),
        }),
      )
      .max(L.cardio),
  }),
  vo2max: z
    .strictObject({ value: n(120), source: z.enum(["benchmark", "resting_hr"]), percentile: n(100).nullable(), at: ts })
    .nullable(),
  stability: z.strictObject({
    sessions28: n(1_000),
    minutes28: n(100_000),
    kinds: z
      .array(z.strictObject({ kind: z.enum(["warmup", "mobility", "stretch", "foam_roll", "yoga", "balance"]), count: n(1_000) }))
      .max(6),
    strengthSessions28: n(1_000),
    warmupsDone28: n(1_000),
  }),
  protein: z.strictObject({
    targetG: n(1_000),
    todayG: n(5_000),
    daysLogged7: n(7),
    adherence7: n(100).nullable(),
    days: z.array(z.strictObject({ day, grams: n(5_000) })).max(L.proteinDays),
  }),
  exercises: z.strictObject({ favorites: z.array(name).max(L.names), avoided: z.array(name).max(L.names) }),
  recovery: z
    .array(
      z.strictObject({
        region: z.enum(["legs", "back", "chest", "shoulders", "arms", "core"]),
        status: z.enum(["fresh", "recovering", "fatigued"]),
        fatigue: n(100),
      }),
    )
    .max(6),
  insights: z
    .array(z.strictObject({ kind: z.enum(["pr", "increase", "deload", "plateau", "milestone"]), exercise: name, title: text, detail: text }))
    .max(L.insights),
  benchmarks: z
    .array(
      z.strictObject({
        id: z.enum([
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
        ]),
        name,
        value: n(1_000_000),
        unit: z.string().max(16),
        percentile: n(100).nullable(),
        at: ts,
      }),
    )
    .max(L.benchmarks),
  training: trainingSchema.optional(),
}) satisfies z.ZodType<CoachContext>;

// ───────────────────────────── coach ─────────────────────────────

export const COACH_LIMITS = {
  /** Body size cap (bytes): messages + context. */
  maxBodyBytes: 96_000,
  /** Turns the client may send (it sends only the last few). */
  maxMessages: 20,
  /** Characters in one user message. */
  maxUserChars: 4_000,
  /** Characters in one earlier assistant message (long answers are truncated by the client). */
  maxAssistantChars: 12_000,
} as const;

export const coachRequestSchema = z.strictObject({
  messages: z
    .array(
      z.discriminatedUnion("role", [
        z.strictObject({ role: z.literal("user"), content: z.string().trim().min(1).max(COACH_LIMITS.maxUserChars) }),
        z.strictObject({ role: z.literal("assistant"), content: z.string().max(COACH_LIMITS.maxAssistantChars) }),
      ]),
    )
    .min(1)
    .max(COACH_LIMITS.maxMessages)
    .refine((m) => m[m.length - 1]?.role === "user", { message: "the last message must be the user's" }),
  context: coachContextSchema.nullable(),
});

export type CoachRequest = z.infer<typeof coachRequestSchema>;

// ───────────────────────────── plans ─────────────────────────────

const exerciseId = z.string().min(1).max(128);

export const planRequestSchema = z.strictObject({
  daysPerWeek: z.literal([2, 3, 4, 5, 6]),
  sessionMinutes: z.literal([30, 45, 60, 75, 90]),
  focus: z.enum(PLAN_FOCUSES),
  equipment: z
    .array(
      z.enum([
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
      ]),
    )
    .max(16),
  notes: z.string().trim().max(1_000),
  experience: z.enum(["beginner", "intermediate", "advanced"]),
  favorites: z.array(exerciseId).max(200),
  avoided: z.array(exerciseId).max(300),
  /** How the lifter likes to train (all optional; the engine's defaults fill the gaps). */
  preferences: z
    .strictObject({
      split: z.enum(["auto", "full_body", "upper_lower", "push_pull", "push_pull_legs"]).nullable().optional(),
      emphasis: z.enum(["strength", "hypertrophy", "balanced"]).nullable().optional(),
      repRange: z.enum(["4-6", "7-12", "8-15"]).nullable().optional(),
      supersetStyle: z.enum(["none", "some", "mostly"]).nullable().optional(),
      raceSessions: z.enum(RACE_SESSIONS).nullable().optional(),
      metconRunM: z.literal([0, 500, 1000]).nullable().optional(),
    })
    .nullable()
    .optional(),
}) satisfies z.ZodType<PlanRequest>;

export const planBodySchema = z.strictObject({
  request: planRequestSchema,
  context: coachContextSchema.nullable(),
});

export type PlanBody = z.infer<typeof planBodySchema>;
