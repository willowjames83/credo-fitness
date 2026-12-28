/**
 * AI plan generation, the pure parts: the catalogue the model may choose from, the output schema,
 * turning a model answer into a `Program`, and the rules a plan must meet. The network calls,
 * the repair round and the rule-based fallback live in `src/server/coach/plan.ts`.
 */
import { allExercises, isAvailable } from "../catalog/exercises";
import { FAVORITE_RATIONALE } from "../engine/generator";
import { isMetcon, stationsTrained } from "../engine/metcon";
import { estimateDurationMin } from "../engine/session";
import { auditProgram } from "../engine/volume";
import type {
  CustomExercise,
  Equipment,
  ExerciseDefinition,
  ExperienceLevel,
  Id,
  MovementPattern,
  MuscleGroup,
  Program,
  ProgramDay,
  ProgramExercise,
  Timestamp,
  TrackingMode,
  TrainingEmphasis,
  TrainingGoal,
} from "../types";

export const PLAN_FOCUSES = ["longevity", "strength", "hypertrophy", "general", "hyrox"] as const;
export type PlanFocus = (typeof PLAN_FOCUSES)[number];

export const PLAN_FOCUS_LABEL: Record<PlanFocus, string> = {
  longevity: "Longevity",
  strength: "Strength",
  hypertrophy: "Muscle",
  general: "General fitness",
  hyrox: "HYROX",
};

export const FOCUS_GOAL: Record<PlanFocus, TrainingGoal> = {
  longevity: "longevity",
  strength: "increase_strength",
  hypertrophy: "build_muscle",
  general: "general_fitness",
  hyrox: "hyrox",
};

export function focusForGoal(goal: TrainingGoal | null | undefined): PlanFocus {
  switch (goal) {
    case "increase_strength":
      return "strength";
    case "build_muscle":
      return "hypertrophy";
    case "general_fitness":
    case "get_lean":
      return "general";
    case "hyrox":
      return "hyrox";
    default:
      return "longevity";
  }
}

/** What the athlete asked for. */
export interface PlanRequest {
  daysPerWeek: 2 | 3 | 4 | 5 | 6;
  sessionMinutes: 30 | 45 | 60 | 75 | 90;
  focus: PlanFocus;
  equipment: Equipment[];
  notes: string;
  experience: ExperienceLevel;
  favorites: Id[];
  avoided: Id[];
}

export interface CatalogueEntry {
  id: Id;
  name: string;
  pattern: MovementPattern;
  equipment: Equipment[];
  tracking: TrackingMode;
  compound: boolean;
  mcgill: boolean;
  favorite: boolean;
  defaults: ExerciseDefinition["defaults"];
}

/** Exercises the gym supports, avoided ones removed, favourites marked. */
export function planCatalogue(
  equipment: readonly Equipment[],
  opts: { favorites?: readonly Id[]; avoided?: readonly Id[]; custom?: readonly CustomExercise[] } = {},
): CatalogueEntry[] {
  const fav = new Set(opts.favorites ?? []);
  const avoid = new Set(opts.avoided ?? []);
  return allExercises(opts.custom)
    .filter((e) => !avoid.has(e.id) && isAvailable(e, equipment))
    .map((e) => ({
      id: e.id,
      name: e.name,
      pattern: e.pattern,
      equipment: e.equipment,
      tracking: e.tracking,
      compound: e.compound,
      mcgill: e.tags?.includes("mcgill") ?? false,
      favorite: fav.has(e.id),
      defaults: e.defaults,
    }));
}

const MEASURE: Record<TrackingMode, string> = {
  weight_reps: "load×reps",
  bodyweight_reps: "reps",
  duration: "seconds",
  carry: "metres",
};

/** One line per exercise: `id | name | pattern | equipment | measure | flags`. Favourites first. */
export function renderCatalogue(entries: readonly CatalogueEntry[]): string {
  const sorted = [...entries].sort(
    (a, b) => Number(b.favorite) - Number(a.favorite) || a.pattern.localeCompare(b.pattern) || a.name.localeCompare(b.name),
  );
  return sorted
    .map((e) => {
      const flags = [e.favorite ? "favourite" : "", e.mcgill ? "mcgill" : "", e.compound ? "compound" : ""].filter(Boolean).join(" ");
      return `${e.id} | ${e.name} | ${e.pattern} | ${e.equipment.join("+")} | ${MEASURE[e.tracking]} | ${flags}`;
    })
    .join("\n");
}

// ───────────────────────────── model output ─────────────────────────────

export interface AiPlanExercise {
  exerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
  restS: number;
  supersetGroup: string | null;
  notes: string | null;
}

export interface AiPlanOutput {
  name: string;
  summary: string;
  description: string;
  difficulty: ExperienceLevel;
  progression: Program["progression"];
  blockWeeks: number;
  days: Array<{ label: string; focus: MuscleGroup[]; exercises: AiPlanExercise[] }>;
}

const MUSCLES: MuscleGroup[] = [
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
];

/** JSON Schema for structured outputs (only the supported subset: no numeric or length bounds). */
export const PLAN_OUTPUT_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["name", "summary", "description", "difficulty", "progression", "blockWeeks", "days"],
  properties: {
    name: { type: "string", description: "Short program name, 2–4 words, no 'AI'." },
    summary: { type: "string", description: "One sentence." },
    description: { type: "string", description: "2–3 sentences: the idea, the weekly progression and the deload." },
    difficulty: { type: "string", enum: ["beginner", "intermediate", "advanced"] },
    progression: { type: "string", enum: ["linear", "double", "undulating"] },
    blockWeeks: { type: "integer", description: "Training weeks before each deload week (3–6)." },
    days: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "focus", "exercises"],
        properties: {
          label: { type: "string" },
          focus: { type: "array", items: { type: "string", enum: MUSCLES } },
          exercises: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["exerciseId", "sets", "repMin", "repMax", "restS", "supersetGroup", "notes"],
              properties: {
                exerciseId: { type: "string", description: "An id from the catalogue, exactly." },
                sets: { type: "integer" },
                repMin: { type: "integer", description: "Reps, or seconds / metres per the catalogue's measure." },
                repMax: { type: "integer" },
                restS: { type: "integer", description: "Rest after each set, in seconds." },
                supersetGroup: { anyOf: [{ type: "string" }, { type: "null" }] },
                notes: { anyOf: [{ type: "string" }, { type: "null" }] },
              },
            },
          },
        },
      },
    },
  },
};

const int = (v: unknown, lo: number, hi: number, fallback: number) => {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.round(v) : fallback;
  return Math.min(hi, Math.max(lo, n));
};
const str = (v: unknown, max: number, fallback = "") => (typeof v === "string" ? v.trim().slice(0, max) : fallback);

/** Upper bounds for a target, by how the exercise is measured (a run is longer than a carry). */
function repBounds({ tracking, pattern }: Pick<CatalogueEntry, "tracking" | "pattern">): [number, number] {
  if (pattern === "cardio") return [100, 5_000];
  switch (tracking) {
    case "duration":
      return [5, 300];
    case "carry":
      return [10, 200];
    default:
      return [1, 50];
  }
}

export interface ToProgramResult {
  program: Program;
  /** Exercise ids the model used that are not in the catalogue (dropped). */
  dropped: string[];
}

/**
 * Turn a model answer into a `Program` (source `"ai"`). Unknown or unsupported exercise ids are
 * dropped, numbers are clamped to sensible ranges, favourites get their rationale, and the day
 * count is cut to what was asked. Never throws: a hopeless answer yields a thin program that
 * `planIssues` rejects.
 */
export function toProgram(
  raw: unknown,
  request: PlanRequest,
  catalogue: readonly CatalogueEntry[],
  opts: { id: Id; now: Timestamp },
): ToProgramResult {
  const out = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof AiPlanOutput, unknown>>;
  const byId = new Map(catalogue.map((e) => [e.id, e]));
  const dropped: string[] = [];
  const rawDays = Array.isArray(out.days) ? out.days.slice(0, request.daysPerWeek) : [];

  const days: ProgramDay[] = rawDays.map((d, i) => {
    const day = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
    const seen = new Set<string>();
    const exercises: ProgramExercise[] = [];
    for (const item of Array.isArray(day.exercises) ? day.exercises.slice(0, 16) : []) {
      const e = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
      const exId = str(e.exerciseId, 128);
      const entry = byId.get(exId);
      if (!entry) {
        if (exId) dropped.push(exId);
        continue;
      }
      if (seen.has(exId)) continue;
      seen.add(exId);
      const [lo, hi] = repBounds(entry);
      const repMin = int(e.repMin, lo, hi, entry.defaults.repMin);
      const repMax = Math.max(repMin, int(e.repMax, lo, hi, entry.defaults.repMax));
      const group = str(e.supersetGroup, 32);
      const notes = str(e.notes, 500);
      exercises.push({
        exerciseId: exId,
        sets: int(e.sets, 1, 8, entry.defaults.sets),
        repMin,
        repMax,
        restS: int(e.restS, 15, 300, entry.defaults.restS),
        supersetGroup: group || null,
        ...(notes ? { notes } : {}),
        rationale: entry.favorite ? FAVORITE_RATIONALE : null,
      });
    }
    const focus = Array.isArray(day.focus)
      ? [...new Set(day.focus.filter((m): m is MuscleGroup => MUSCLES.includes(m as MuscleGroup)))]
      : [];
    return {
      id: `${opts.id}-d${i + 1}`,
      label: str(day.label, 100) || `Day ${i + 1}`,
      focus,
      exercises,
    };
  });

  const difficulty = (["beginner", "intermediate", "advanced"] as const).find((x) => x === out.difficulty) ?? request.experience;
  const progression = (["linear", "double", "undulating"] as const).find((x) => x === out.progression) ?? "double";
  const program: Program = {
    id: opts.id,
    createdAt: opts.now,
    updatedAt: opts.now,
    deletedAt: null,
    name: str(out.name, 120) || "Your Credo plan",
    summary: str(out.summary, 1_000),
    description: str(out.description, 5_000),
    source: "ai",
    libraryId: null,
    goal: FOCUS_GOAL[request.focus],
    difficulty,
    daysPerWeek: days.length,
    days,
    progression,
    blockWeeks: int(out.blockWeeks, 0, 12, 4),
  };
  return { program, dropped: [...new Set(dropped)] };
}

// ───────────────────────────── rules ─────────────────────────────

export interface PlanIssue {
  /** `error` must be fixed (repair or fall back); `warning` is reported but acceptable. */
  severity: "error" | "warning";
  /**
   * `audit` is a finding of the engine's `auditProgram` for the lifter's goal (volume bands,
   * pattern coverage and balance, and the goal's carry / bracing core / power requirements) —
   * the one rule set every plan follows, AI or not; `rule` names the audit check.
   */
  code: "day_count" | "thin_day" | "too_long" | "no_deload" | "audit" | "invalid" | "favourites_unused";
  message: string;
  rule?: string;
}

/** Minimum exercises per session for a plan to count as more than a sketch. */
export const MIN_EXERCISES_PER_DAY = 3;

/** Audit notes reported as warnings (the first few; the rest add nothing to a repair prompt). */
const MAX_AUDIT_WARNINGS = 4;

/**
 * Check a program against what was asked (days, session length, block length, favourites) and
 * against the engine's `auditProgram` for the request's goal. Empty = good to save. Engine-built
 * plans pass for every goal by construction (`generateProgram` audits its own output).
 */
export function planIssues(
  program: Program,
  request: PlanRequest,
  catalogue: readonly CatalogueEntry[],
  opts: { emphasis?: TrainingEmphasis; custom?: CustomExercise[] } = {},
): PlanIssue[] {
  const issues: PlanIssue[] = [];
  const byId = new Map(catalogue.map((e) => [e.id, e]));
  const entries = program.days.flatMap((d) => d.exercises).map((e) => byId.get(e.exerciseId)).filter((e): e is CatalogueEntry => !!e);

  if (program.days.length !== request.daysPerWeek) {
    issues.push({
      severity: "error",
      code: "day_count",
      message: `The plan has ${program.days.length} days; ${request.daysPerWeek} were asked for.`,
    });
  }
  for (const day of program.days) {
    if (day.exercises.length < MIN_EXERCISES_PER_DAY && !day.exercises.some(isMetcon)) {
      issues.push({ severity: "error", code: "thin_day", message: `"${day.label}" has only ${day.exercises.length} exercises.` });
    }
    const minutes = estimateDurationMin(day.exercises, opts.custom);
    if (minutes > request.sessionMinutes + Math.max(10, request.sessionMinutes * 0.15)) {
      issues.push({
        severity: "error",
        code: "too_long",
        message: `"${day.label}" runs about ${minutes} minutes; sessions must fit ${request.sessionMinutes}.`,
      });
    }
  }
  if (program.blockWeeks < 3 || program.blockWeeks > 8) {
    issues.push({ severity: "error", code: "no_deload", message: "Deload cadence must be every 3–8 weeks." });
  }
  if (program.days.length > 0) {
    const audit = auditProgram(program, {
      goal: FOCUS_GOAL[request.focus],
      experience: request.experience,
      emphasis: opts.emphasis,
      equipment: [...new Set<Equipment>([...request.equipment, "bodyweight"])],
      sessionMinutes: request.sessionMinutes,
      custom: opts.custom,
    });
    // Unknown ids are dropped (and reported) by `toProgram`; time has its own rule above.
    for (const e of audit.errors) if (e.code !== "unknown_exercise") issues.push({ severity: "error", code: "audit", rule: e.code, message: e.message });
    for (const n of audit.notes.filter((x) => x.code !== "time").slice(0, MAX_AUDIT_WARNINGS)) issues.push({ severity: "warning", code: "audit", rule: n.code, message: n.message });
  }
  // The engine only notes how many stations a race week trains; a week with none is not a race week.
  if (request.focus === "hyrox" && program.days.length > 0 && stationsTrained(program).length === 0) {
    issues.push({ severity: "error", code: "audit", rule: "stations", message: "A HYROX week needs metcons: rounds of 2–3 race stations with the role metcon." });
  }
  const favs = catalogue.filter((e) => e.favorite);
  if (favs.length > 0 && !entries.some((e) => e.favorite)) {
    issues.push({ severity: "warning", code: "favourites_unused", message: "None of the athlete's favourites are in the plan." });
  }
  return issues;
}

export const hasBlockingIssues = (issues: readonly PlanIssue[]) => issues.some((i) => i.severity === "error");

/** Exercise ids in a program that the given equipment cannot support (should be none). */
export function unsupportedExercises(program: Program, equipment: readonly Equipment[], custom?: readonly CustomExercise[]): Id[] {
  const defs = new Map(allExercises(custom).map((e) => [e.id, e]));
  return program.days
    .flatMap((d) => d.exercises)
    .filter((e) => {
      const def = defs.get(e.exerciseId);
      return !def || !isAvailable(def, equipment);
    })
    .map((e) => e.exerciseId);
}
