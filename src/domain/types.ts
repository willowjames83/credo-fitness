/**
 * Credo data model — the contract shared by the domain engine, the local database,
 * the sync protocol and every screen.
 *
 * Rules:
 *  - Canonical units are SI: kilograms, metres, seconds, centimetres. Display units are a
 *    presentation concern (see `domain/units`). Never store pounds or miles.
 *  - Timestamps are epoch milliseconds (`number`). Calendar days are local `DayKey` strings.
 *  - Every stored record extends `SyncMeta`. Deletes are soft (`deletedAt`), so they sync.
 *  - Derived state (1RMs, PRs, recovery, scores, insights, streaks) is NEVER stored. It is
 *    computed by pure functions in `src/domain` from the logged records below.
 */

// ───────────────────────────── primitives ─────────────────────────────

/** Epoch milliseconds. */
export type Timestamp = number;
/** Local calendar day, `YYYY-MM-DD`. */
export type DayKey = string;
/** UUID v4 (or a stable slug for built-in catalogue items and singletons). */
export type Id = string;

export interface SyncMeta {
  id: Id;
  createdAt: Timestamp;
  /** Last local mutation. Sync is last-write-wins on this field, per record. */
  updatedAt: Timestamp;
  /** Soft delete marker. Deleted records are hidden everywhere and pruned by sync. */
  deletedAt?: Timestamp | null;
}

export type Pillar = "strength" | "stability" | "cardio" | "nutrition";
/** Categories beyond the four pillars that a person can turn on (daily check-ins). */
export type ExtraCategory = "sleep" | "mind" | "steps" | "alcohol";
/** Everything the Credo Score can count: the four pillars and the extras. */
export type ScoreCategory = Pillar | ExtraCategory;
/** How much a category counts toward the total; "off" leaves it out. */
export type Importance = "off" | "low" | "medium" | "high";
export type ScoreDomain = "credo" | ScoreCategory;

export type Sex = "male" | "female";
export type ExperienceLevel = "beginner" | "intermediate" | "advanced";
export type TrainingGoal =
  | "longevity"
  | "build_muscle"
  | "increase_strength"
  | "get_lean"
  | "general_fitness"
  /** Hybrid racing: eight 1 km runs, each followed by a functional station (HYROX). */
  | "hyrox";

export type MassUnit = "lb" | "kg";
export type DistanceUnit = "mi" | "km";

export type MuscleGroup =
  | "chest"
  | "back"
  | "shoulders"
  | "biceps"
  | "triceps"
  | "forearms"
  | "traps"
  | "core"
  | "quads"
  | "hamstrings"
  | "glutes"
  | "calves";

/** Recovery is tracked per region, not per muscle. */
export type MuscleRegion = "legs" | "back" | "chest" | "shoulders" | "arms" | "core";

export type Equipment =
  | "barbell"
  | "dumbbell"
  | "kettlebell"
  | "cable"
  | "machine"
  | "bodyweight"
  | "bands"
  | "pull_up_bar"
  | "bench"
  | "rack"
  | "trap_bar"
  | "medicine_ball"
  | "rower"
  | "bike"
  | "ski_erg"
  | "sled";

/**
 * What an exercise does in a session (PROGRAMMING.md §3.3). Drives sets, rest, target effort,
 * warm-ups, superset pairing and which levers the time fit may pull. `metcon`: one movement of a
 * round (a superset done for time, often opened by a run; see `engine/metcon.ts`).
 */
export type ExerciseRole = "primer" | "power" | "main" | "secondary" | "accessory" | "core" | "carry" | "metcon";

/** How an exercise progresses from session to session (PROGRAMMING.md §3.4). */
export type ProgressionMode = "linear" | "double" | "top_set" | "reps_to_load" | "time_distance";

/** One-tap readiness check-in before a session. */
export type Readiness = "great" | "normal" | "low";

export type SupersetStyle = "none" | "some" | "mostly";
export type SplitPreference = "auto" | "full_body" | "upper_lower" | "push_pull" | "push_pull_legs";
export type TrainingEmphasis = "strength" | "hypertrophy" | "balanced";
export type RepRangePreference = "4-6" | "7-12" | "8-15";
/** What a race plan's week holds: strength days, metcon days, or both in turn. */
export type RaceSessions = "mixed" | "strength" | "metcon";
/** Metres run between the rounds of a metcon (0 = no run). */
export type MetconRun = 0 | 500 | 1000;

export type MovementPattern =
  | "push"
  | "pull"
  | "hinge"
  | "squat"
  | "lunge"
  | "carry"
  | "core"
  | "power"
  | "isolation"
  /** Running and ergs inside a strength session: a distance, never hard sets for a muscle. */
  | "cardio";

// ───────────────────────────── catalogue (static, shipped in the bundle) ─────────────────────────────

/** How a set of this exercise is measured, which decides the inputs the logger shows. */
export type TrackingMode =
  | "weight_reps" // barbell bench: load × reps
  | "bodyweight_reps" // pull-up: optional added load × reps
  | "duration" // plank, dead hang: seconds (optional load)
  | "carry"; // farmer carry: load per hand × distance (m) or duration

export interface ExerciseDefinition {
  /** Stable snake_case slug, e.g. `bench_press`. Custom exercises use a UUID. */
  id: Id;
  name: string;
  aliases?: string[];
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  /** Everything required to perform it. An exercise is available if the gym has all of these. */
  equipment: Equipment[];
  pattern: MovementPattern;
  /** Multi-joint lift that anchors a session (gets warm-up sets, longer rest, is never auto-rotated when `staple`). */
  compound: boolean;
  /** Core lifts that are never rotated out by the variety engine. */
  staple?: boolean;
  difficulty: ExperienceLevel;
  tracking: TrackingMode;
  /** Load is per side / per hand (dumbbells, unilateral work). */
  perSide: boolean;
  /**
   * Conservative starting working load as a fraction of bodyweight for an intermediate male.
   * 0 for unloaded exercises. Scaled by experience and sex in `domain/engine/weights`.
   */
  bodyweightMultiplier: number;
  /** Smallest sensible load jump in kg (2.5 for barbell, 1 for small dumbbells, …). */
  incrementKg: number;
  defaults: { sets: number; repMin: number; repMax: number; restS: number };
  /** 3–4 short coaching cues. */
  cues: string[];
  /** 1–3 common mistakes. */
  mistakes?: string[];
  /** Optional external demo video (YouTube). */
  videoUrl?: string;
  /** Used by the stability score and by warm-up generation. */
  tags?: Array<"mcgill" | "unilateral" | "anti_rotation" | "grip" | "balance" | "power">;
  /**
   * Bodyweight progression ladder this exercise belongs to, ordered easier → harder ids
   * (e.g. incline push-up → push-up → decline push-up). Every rung is a catalogue id.
   */
  ladder?: Id[];
}

export interface MobilityDrill {
  id: Id;
  name: string;
  kind: "activation" | "mobility" | "stretch" | "foam_roll" | "balance" | "breath";
  /** Regions this drill prepares or restores. */
  regions: MuscleRegion[];
  /** Movement patterns it prepares for (drives warm-up generation). */
  preparesFor: MovementPattern[];
  /** Either a hold/flow time or a rep count, optionally per side. */
  durationS?: number;
  reps?: number;
  perSide: boolean;
  cues: string[];
}

/** Reference entry for the protein lookup: grams of protein in a typical serving. */
export interface ProteinSource {
  id: Id;
  name: string;
  brand?: string;
  /** Human serving label, e.g. "4 oz cooked (113 g)". */
  serving: string;
  proteinG: number;
}

export type BenchmarkId =
  | "hex_bar_deadlift"
  | "back_squat"
  | "bench_press"
  | "pull_ups"
  | "push_ups"
  | "dead_hang"
  | "farmer_carry"
  | "plank"
  | "row_1000m"
  | "norwegian_4x4"
  // Supplementary longevity markers (not part of the Ten, but tracked and scored).
  | "vo2max"
  | "single_leg_balance"
  | "wall_sit";

export interface BenchmarkDefinition {
  id: BenchmarkId;
  name: string;
  pillar: Pillar;
  /** Canonical stored unit of `BenchmarkResult.value`. */
  unit: "kg" | "reps" | "seconds" | "watts" | "ml_kg_min";
  /** True when a smaller value is better (1000 m row time). */
  lowerIsBetter: boolean;
  /** Result is normalised by bodyweight before lookup (barbell lifts, farmer carry). */
  relativeToBodyweight: boolean;
  /** Part of the headline Credo Ten. */
  inCredoTen: boolean;
  /** Exercise whose logged sets also count as a result (best e1RM), if any. */
  linkedExerciseId?: Id;
  howToTest: string[];
}

// ───────────────────────────── user records (stored + synced) ─────────────────────────────

/** Singleton, id = "me". */
export interface Profile extends SyncMeta {
  name: string;
  /** Age is derived from this so it stays correct over time. */
  birthYear: number;
  /** Which reference standards to score against. */
  sex: Sex;
  heightCm?: number | null;
  /** Current bodyweight. The latest `BodyMetric` of kind `weight` overrides this when newer. */
  massKg: number;
  experience: ExperienceLevel;
  goal: TrainingGoal;
  units: { mass: MassUnit; distance: DistanceUnit };
  onboardedAt?: Timestamp | null;
}

/** Singleton, id = "me". */
export interface Preferences extends SyncMeta {
  // Training
  daysPerWeek: 2 | 3 | 4 | 5 | 6;
  sessionMinutes: 30 | 45 | 60 | 75 | 90;
  enableSupersets: boolean;
  /** How much of a session is paired. When set it wins over `enableSupersets` (true ≈ "some"). */
  supersetStyle?: SupersetStyle | null;
  /** Weekly split; "auto" (or absent) uses the recommended split for the day count. */
  split?: SplitPreference | null;
  /** Training emphasis; absent → derived from `Profile.goal`. */
  emphasis?: TrainingEmphasis | null;
  /** Rep range for main and secondary compounds; absent → derived from the emphasis. */
  repRange?: RepRangePreference | null;
  /** Race goal only: the kinds of session in the week; absent → "mixed". */
  raceSessions?: RaceSessions | null;
  /** Metres run between metcon rounds; absent → 1,000. */
  metconRunM?: MetconRun | null;
  variety: "low" | "medium" | "high";
  focusMuscles: MuscleGroup[];
  excludeMuscles: MuscleGroup[];
  activeGymProfileId?: Id | null;
  defaultRestS?: number | null;
  autoStartRestTimer: boolean;
  // Cardio
  zone2TargetMinPerWeek: number;
  /** Overrides the age-predicted max heart rate. */
  maxHrOverride?: number | null;
  // Nutrition (protein only)
  /** Manual override in grams per day; when null the target is computed from the profile. */
  proteinTargetG?: number | null;
  // Stability
  warmupBeforeWorkout: boolean;
  // Scoring (all optional; absent → the defaults in `scoring/personal.ts`)
  /** What counts toward the Credo Score and how much. Absent categories keep their default. */
  scoring?: Partial<Record<ScoreCategory, Importance>> | null;
  /** Daily step target (default 8,000). */
  stepsTarget?: number | null;
  /** Drinks a week to stay at or under (default 7; 0 for none). */
  alcoholWeeklyLimit?: number | null;
  /** Days a week to meditate or journal (default 5). */
  mindDaysTarget?: number | null;
  /** Strength sessions a week to aim for (default: the active plan's days per week). */
  strengthDaysTarget?: number | null;
  /** Mobility, stretching or balance sessions a week to aim for (default 3). */
  stabilitySessionsTarget?: number | null;
  /** Hours of sleep a night to aim for (default 7). */
  sleepTargetH?: number | null;
}

export interface GymProfile extends SyncMeta {
  name: string;
  location: "home" | "commercial_gym" | "outdoor";
  equipment: Equipment[];
}

export interface ProgramExercise {
  exerciseId: Id;
  sets: number;
  repMin: number;
  repMax: number;
  restS: number;
  /** Exercises in a day sharing the same group label are performed as a superset. */
  supersetGroup?: string | null;
  optional?: boolean;
  notes?: string;
  /** Why the engine chose this exercise (e.g. "Because it's a favourite"). Set by generated plans. */
  rationale?: string | null;
  /** Role in the session (set by generated and library plans; inferred when absent). */
  role?: ExerciseRole | null;
  /** Progression mode (set by generated and library plans; inferred when absent). */
  progression?: ProgressionMode | null;
  /** Fixed reps-in-reserve target that overrides the block's effort ramp. */
  targetRir?: number | null;
}

export interface ProgramDay {
  id: Id;
  label: string;
  focus: MuscleGroup[];
  exercises: ProgramExercise[];
}

export interface Program extends SyncMeta {
  name: string;
  summary: string;
  description?: string;
  /** library = built-in template copy, adaptive = generated by the rule engine, ai = Claude, custom = user-built. */
  source: "library" | "adaptive" | "ai" | "custom";
  /** Built-in template this was instantiated from. */
  libraryId?: Id | null;
  goal: TrainingGoal;
  difficulty: ExperienceLevel;
  daysPerWeek: number;
  days: ProgramDay[];
  progression: "linear" | "double" | "undulating";
  /** Weeks in a block before a deload week (volume −40%). 0 = no scheduled deload. */
  blockWeeks: number;
}

/** Singleton, id = "me". Where the user is in their active program. */
export interface ProgramState extends SyncMeta {
  activeProgramId: Id | null;
  startedAt: Timestamp | null;
  /** 1-based training week within the program. */
  week: number;
  /** Index into `Program.days` of the next session to perform. */
  nextDayIndex: number;
}

export type SetKind = "warmup" | "working";

export interface WorkoutSet {
  id: Id;
  kind: SetKind;
  /** External load. For `perSide` exercises this is the load per hand. 0 for unloaded. */
  massKg: number;
  reps?: number | null;
  durationS?: number | null;
  distanceM?: number | null;
  /** Reps in reserve for this set, when the user reports it. */
  rir?: number | null;
  /** Prescribed reps for this set (seconds for holds, metres for carries). */
  targetReps?: number | null;
  /** Prescribed reps in reserve for this set. */
  targetRir?: number | null;
  /** Set when the user checks the set off. Unchecked sets are ignored by all calculations. */
  completedAt?: Timestamp | null;
}

export interface WorkoutExercise {
  id: Id;
  exerciseId: Id;
  /** Prescription shown to the user. */
  target: { sets: number; repMin: number; repMax: number; restS: number };
  /** Recommended working load when the session was generated (for "why this weight" and adherence). */
  recommendedKg?: number | null;
  rationale?: string | null;
  /** The rationale in one short line (about 60 characters), shown by default. Optional: older records have none. */
  rationaleShort?: string | null;
  supersetGroup?: string | null;
  sets: WorkoutSet[];
  /** Post-exercise effort: reps in reserve on the hardest set (0, 1, 2, 3 = "3 or more"). */
  rir?: number | null;
  notes?: string;
  skipped?: boolean;
  role?: ExerciseRole | null;
  progression?: ProgressionMode | null;
}

export interface Workout extends SyncMeta {
  status: "active" | "completed";
  kind: "strength" | "benchmark";
  name: string;
  startedAt: Timestamp;
  endedAt?: Timestamp | null;
  programId?: Id | null;
  programDayId?: Id | null;
  programWeek?: number | null;
  gymProfileId?: Id | null;
  /** Bodyweight at the time, so historical relative-strength numbers stay correct. */
  bodyMassKg: number;
  /** Linked warm-up routine was completed before this session. */
  warmupDone: boolean;
  /** Readiness check-in before the session, when given. */
  readiness?: Readiness | null;
  /** Built as a deload session (scheduled or reactive). */
  isDeload?: boolean | null;
  exercises: WorkoutExercise[];
  notes?: string;
}

/** User-created exercise. Same shape as the catalogue so the engine treats both alike. */
export interface CustomExercise extends SyncMeta {
  definition: ExerciseDefinition;
}

/**
 * The user's stance on one exercise. `id` is the exercise id (catalogue slug or custom UUID), so
 * there is at most one record per exercise.
 *
 * Favourites are strongly preferred everywhere the engine chooses an exercise (plan generation,
 * rotation, swap suggestions, AI plans). Avoided exercises are never chosen automatically.
 */
export interface ExerciseSetting extends SyncMeta {
  favorite: boolean;
  avoid: boolean;
  /** Personal note shown on the exercise and in the logger ("narrow grip", "left knee: keep it light"). */
  note?: string | null;
}

export type CardioType =
  | "run"
  | "walk"
  | "hike"
  | "cycle"
  | "row"
  | "swim"
  | "elliptical"
  | "stairs"
  | "ruck"
  | "other";

export type CardioProtocol = "zone2" | "norwegian_4x4" | "intervals" | "tempo" | "free";

export interface CardioSession extends SyncMeta {
  type: CardioType;
  protocol: CardioProtocol;
  startedAt: Timestamp;
  durationS: number;
  distanceM?: number | null;
  avgHr?: number | null;
  maxHr?: number | null;
  calories?: number | null;
  /** Seconds in heart-rate zones 1–5. When absent, zones are estimated from avgHr or protocol. */
  zoneSeconds?: [number, number, number, number, number] | null;
  /** Session effort, 1–10. */
  rpe?: number | null;
  avgWatts?: number | null;
  notes?: string;
  source: "manual" | "timer" | "import";
}

export interface MobilitySession extends SyncMeta {
  kind: "warmup" | "mobility" | "stretch" | "foam_roll" | "yoga" | "balance";
  startedAt: Timestamp;
  durationS: number;
  /** Built-in or generated routine name. */
  routineName?: string | null;
  drillIds: Id[];
  /** Warm-ups are linked to the workout they preceded. */
  workoutId?: Id | null;
  notes?: string;
}

export interface BenchmarkResult extends SyncMeta {
  benchmarkId: BenchmarkId;
  /** In the definition's canonical unit. For lifts this is the estimated 1RM in kg. */
  value: number;
  /** Raw test for lifts (e.g. 100 kg × 5), kept for display. */
  detail?: { massKg?: number; reps?: number; distanceM?: number } | null;
  testedAt: Timestamp;
  bodyMassKg: number;
  notes?: string;
}

/**
 * Credo tracks one nutrition number: daily protein. There is no food diary and no calorie or
 * macro tracking.
 */
export interface ProteinEntry extends SyncMeta {
  day: DayKey;
  loggedAt: Timestamp;
  /** Grams of protein. */
  grams: number;
  /** What it was, when the user says ("Protein shake", "Chicken breast"). */
  label?: string | null;
  /** `ProteinSource.id` or `ProteinPreset.id` it was added from, if any. */
  sourceId?: Id | null;
}

/** A user-saved one-tap add, e.g. "Morning shake · 30 g". */
export interface ProteinPreset extends SyncMeta {
  name: string;
  grams: number;
  /** Position in the user's preset list (ascending). Absent on older presets: they sort by `createdAt`. */
  sortOrder?: number | null;
}

export type BodyMetricKind =
  | "weight" // kg
  | "body_fat" // %
  | "waist" // cm
  | "resting_hr" // bpm
  | "hrv" // ms
  | "sleep" // hours
  | "sleep_quality" // how the night felt: 1 poor, 2 fair, 3 good, 4 great
  | "steps" // count
  | "alcohol" // drinks that day (0 is a logged dry day)
  | "meditation" // minutes that day
  | "journal"; // 1 = journaled that day

export interface BodyMetric extends SyncMeta {
  day: DayKey;
  kind: BodyMetricKind;
  value: number;
  source: "manual" | "import";
}

export interface CoachMessage extends SyncMeta {
  threadId: Id;
  role: "user" | "assistant";
  content: string;
}

// ───────────────────────────── collections ─────────────────────────────

/** Every synced collection, keyed by its table name in the local DB and the sync protocol. */
export interface Collections {
  profile: Profile;
  preferences: Preferences;
  gymProfiles: GymProfile;
  programs: Program;
  programState: ProgramState;
  workouts: Workout;
  customExercises: CustomExercise;
  exerciseSettings: ExerciseSetting;
  cardioSessions: CardioSession;
  mobilitySessions: MobilitySession;
  benchmarkResults: BenchmarkResult;
  proteinEntries: ProteinEntry;
  proteinPresets: ProteinPreset;
  bodyMetrics: BodyMetric;
  coachMessages: CoachMessage;
}

export type CollectionName = keyof Collections;

export const COLLECTION_NAMES = [
  "profile",
  "preferences",
  "gymProfiles",
  "programs",
  "programState",
  "workouts",
  "customExercises",
  "exerciseSettings",
  "cardioSessions",
  "mobilitySessions",
  "benchmarkResults",
  "proteinEntries",
  "proteinPresets",
  "bodyMetrics",
  "coachMessages",
] as const satisfies readonly CollectionName[];

/** Id used by the three singleton collections. */
export const SINGLETON_ID = "me";

/**
 * A full, in-memory view of one user's data. Every derived-state function takes this (or a
 * subset) plus an `asOf` timestamp, which makes history, trends and tests trivial.
 */
export interface UserData {
  profile: Profile | null;
  preferences: Preferences | null;
  gymProfiles: GymProfile[];
  programs: Program[];
  programState: ProgramState | null;
  workouts: Workout[];
  customExercises: CustomExercise[];
  exerciseSettings: ExerciseSetting[];
  cardioSessions: CardioSession[];
  mobilitySessions: MobilitySession[];
  benchmarkResults: BenchmarkResult[];
  proteinEntries: ProteinEntry[];
  proteinPresets: ProteinPreset[];
  bodyMetrics: BodyMetric[];
}

// ───────────────────────────── derived shapes (computed, never stored) ─────────────────────────────

export interface PillarScore {
  pillar: Pillar;
  /** 0–100, or null when there is not enough data to score honestly. */
  score: number | null;
  label: string;
  /** Named sub-components, each 0–100 with its weight, for the "why" breakdown. */
  components: Array<{ key: string; label: string; score: number; weight: number; detail?: string }>;
}

/** A category's score: the shape of `PillarScore`, for any category. */
export type CategoryScore = Omit<PillarScore, "pillar"> & { pillar: ScoreCategory };

export interface CredoScores {
  asOf: Timestamp;
  /** Weighted composite of the pillars that have a score. Null until at least one pillar scores. */
  credo: number | null;
  label: string;
  pillars: Record<Pillar, PillarScore>;
}

/** The Credo Score as this person set it up: which categories count and by how much. */
export interface PersonalScores extends CredoScores {
  /** Every category's score, whether it counts or not. */
  categories: Record<ScoreCategory, CategoryScore>;
  /** The categories that count, in display order. */
  enabled: ScoreCategory[];
  /** Each category's share of the total, 0–1, summing to 1 over `enabled` (0 when off). */
  shares: Record<ScoreCategory, number>;
}

export interface PersonalRecord {
  exerciseId: Id;
  workoutId: Id;
  achievedAt: Timestamp;
  /** Estimated 1RM in kg. */
  e1rmKg: number;
  previousE1rmKg: number | null;
  set: { massKg: number; reps: number };
  /**
   * Optional (absent = "e1rm"). "e1rm": a new best estimated 1RM (loaded compound lifts).
   * "reps": a set record for power and accessory work, where a 1RM is noise (`liftMeasure`):
   * more reps than ever at this load or heavier, or (with `previousReps` null) a heaviest-yet load
   * for the prescribed reps. `recordKind` names the two.
   */
  kind?: "e1rm" | "reps";
  /** Set records: the best reps at this load or heavier before this one; null for a heaviest-yet load. */
  previousReps?: number | null;
}

export interface RegionRecovery {
  region: MuscleRegion;
  /** 0 = fully recovered, 100 = just trained hard. */
  fatigue: number;
  status: "fresh" | "recovering" | "fatigued";
  lastTrainedAt: Timestamp | null;
  readyAt: Timestamp | null;
}

export type InsightKind = "pr" | "increase" | "deload" | "plateau" | "milestone";

export interface ProgressionInsight {
  kind: InsightKind;
  exerciseId: Id;
  title: string;
  detail: string;
  currentKg?: number;
  suggestedKg?: number;
}
