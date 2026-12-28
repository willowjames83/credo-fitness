/**
 * The strength engine's rules applied to AI plans (docs/PROGRAMMING.md): the lifter's preferences
 * (split, emphasis, rep range, superset style) in the prompt, roles and progression modes in the
 * output schema, six-week blocks at 1–2 reps in reserve, and `auditProgram` as the check that
 * decides between keeping, repairing and falling back.
 *
 * Server-side wrapper around `@/domain/coach`, whose `planIssues` holds the one rule set.
 */
import {
  DEFAULT_BLOCK_WEEKS,
  REP_RANGES,
  ROLES,
  DEFAULT_METCON_RUN,
  DEFAULT_RACE_SESSIONS,
  METCON_GROUP,
  RACE_STATIONS,
  defaultRepRange,
  emphasisForGoal,
  raceWeek,
  splitFor,
  type ExerciseRole,
  type MetconRun,
  type Program,
  type ProgressionMode,
  type RaceSessions,
  type RepRangePreference,
  type SplitPreference,
  type SupersetStyle,
  type TrainingEmphasis,
} from "@/domain";
import { FOCUS_GOAL, PLAN_OUTPUT_SCHEMA, planIssues, type CatalogueEntry, type PlanIssue, type PlanRequest } from "@/domain/coach";

export interface PlanPreferencesInput {
  split?: SplitPreference | null;
  emphasis?: TrainingEmphasis | null;
  repRange?: RepRangePreference | null;
  supersetStyle?: SupersetStyle | null;
  /** HYROX focus only. */
  raceSessions?: RaceSessions | null;
  metconRunM?: MetconRun | null;
}

/** A plan request with the lifter's preferences. */
export type PlanRequestWithPrefs = PlanRequest & { preferences?: PlanPreferencesInput | null };

export const PROGRESSION_MODES: readonly ProgressionMode[] = ["linear", "double", "top_set", "reps_to_load", "time_distance"];

/** The preferences with the engine's defaults filled in. */
export function resolvedPreferences(request: PlanRequestWithPrefs): Required<{ [K in keyof PlanPreferencesInput]: NonNullable<PlanPreferencesInput[K]> }> {
  const goal = FOCUS_GOAL[request.focus];
  const emphasis = request.preferences?.emphasis ?? emphasisForGoal(goal);
  return {
    split: request.preferences?.split ?? "auto",
    emphasis,
    repRange: request.preferences?.repRange ?? defaultRepRange(emphasis),
    supersetStyle: request.preferences?.supersetStyle ?? "some",
    raceSessions: request.preferences?.raceSessions ?? DEFAULT_RACE_SESSIONS,
    metconRunM: request.preferences?.metconRunM ?? DEFAULT_METCON_RUN,
  };
}

export const PLAN_RULES_PROMPT = `Credo's programming standard (these override anything above that disagrees):
11. Effort: every working set is prescribed at 1–2 reps in reserve — never to failure by design. Primer, power and carries are easier; the app sets per-set targets itself.
12. Blocks: six training weeks, then a deload week (about half the sets at ~90% loads). Set blockWeeks to 6 and describe the progression in those terms.
13. Give every exercise a role — primer (McGill Big 3), power, main (the day's heavy compound), secondary (other compounds), accessory (isolation), core or carry — and a progression mode: linear (beginner main lifts), double (reps then load: secondary lifts, accessories, dumbbell and machine work, hypertrophy main lifts), top_set (one heavy top set + back-offs: strength-emphasis barbell main lifts), reps_to_load (bodyweight reps), time_distance (holds and carries).
14. Volume: count hard sets per muscle per week (1 for each main muscle, ½ for each helper muscle; primer and power don't count). Every major muscle (chest, back, shoulders, quads, hamstrings, glutes, core) gets at least 4; none more than about 1.5 × the top of a 10–20 set band; no more than 10 hard sets for one muscle in one session. Pull at least as much as you push; hinge within 30% of squat + lunge; include single-leg work; train both horizontal and vertical pushing and pulling.
15. Honour the athlete's split, emphasis, rep range and superset style below. Superset groups use one letter per pair ("A", "B"…) on consecutive exercises; pair antagonists or non-competing upper + lower moves, never two exercises sharing a main muscle, two heavily spine-loaded lifts or two main lifts. Rest inside a pair is 30 s; the pair's restS is the rest after the round (60–120 s).`;

const SPLIT_TEXT: Record<Exclude<SplitPreference, "auto">, string> = {
  full_body: "full body every session",
  upper_lower: "upper / lower",
  push_pull: "push (with squats and lunges) / pull (with hinges)",
  push_pull_legs: "push / pull / legs",
};

const EMPHASIS_TEXT: Record<TrainingEmphasis, string> = {
  strength: "strength — heavier main lifts, an extra main set, longer rests, volume near the low end of the band",
  hypertrophy: "hypertrophy — volume near the top of the band, reps-then-load progression",
  balanced: "balanced — the middle of the volume band",
};

const SUPERSET_TEXT: Record<SupersetStyle, string> = {
  none: "none — every exercise straight, full rest",
  some: "some — pair antagonist accessories only",
  mostly: "mostly — after the primer, build the day from A1/A2, B1/B2 pairs (a leftover small move may join as a third)",
};

/** The generator's preference fields for the rule-based fallback. */
export function prefsForGenerator(request: PlanRequestWithPrefs) {
  const p = resolvedPreferences(request);
  return { split: p.split, emphasis: p.emphasis, repRange: p.repRange, supersetStyle: p.supersetStyle, enableSupersets: p.supersetStyle !== "none", raceSessions: p.raceSessions, metconRunM: p.metconRunM };
}

/** What a HYROX week is made of, in place of a split. */
function raceLines(days: number, sessions: RaceSessions, runM: MetconRun): string[] {
  const stations = RACE_STATIONS.map((s) => `${s.name} (${s.race}): ${s.options.slice(0, 3).map((x) => x.id).join(" or ")}`).join("; ");
  return [
    `Race week — days in order: ${raceWeek(days, sessions).map((d) => d.label).join(", ")}. These lines replace the split, and rules 4–5 where they disagree.`,
    `A Metcon day is at most one main lift, then one metcon: a block of consecutive exercises that share supersetGroup "${METCON_GROUP}" and role "metcon", with the same sets (the rounds, 3–6) and the same restS (60–90 s after each round; nothing between movements). ${runM > 0 ? `The block opens with run at repMin = repMax = ${runM} (metres), then` : "No run: the block is"} two or three stations.`,
    `A Strength day is heavy full-body lifting (squat, hinge, push, pull), then a finisher: a metcon block of two stations for 3 rounds, no run.`,
    `Stations — cover as many of the eight as the catalogue allows across the week, never two leg or two grip stations in one block: ${stations}.`,
  ];
}

/** Lines added to the user message. */
export function preferenceLines(request: PlanRequestWithPrefs): string[] {
  const p = resolvedPreferences(request);
  const plan = splitFor(request.daysPerWeek, p.split);
  const [a, b] = REP_RANGES[p.repRange].compound;
  const [c, d] = REP_RANGES[p.repRange].accessory;
  const race = request.focus === "hyrox";
  return [
    ...(race ? raceLines(request.daysPerWeek, p.raceSessions, p.metconRunM) : []),
    ...(race ? [] : [`Split: ${p.split === "auto" ? `Credo's recommendation (${SPLIT_TEXT[plan.split]})` : SPLIT_TEXT[p.split as Exclude<SplitPreference, "auto">]} — days: ${plan.days.map((x) => x.label).join(", ")}`]),
    `Emphasis: ${EMPHASIS_TEXT[p.emphasis]}`,
    `Rep range: ${a}–${b} on main and secondary compounds, ${c}–${d} on accessories`,
    `Supersets: ${SUPERSET_TEXT[p.supersetStyle]}`,
    `Preference keys: split=${p.split} emphasis=${p.emphasis} repRange=${p.repRange} supersets=${p.supersetStyle}${race ? ` race=${p.raceSessions} run=${p.metconRunM}` : ""}`,
  ];
}

/** The output schema with a role and progression mode on every exercise. */
export function planOutputSchema(): Record<string, unknown> {
  const s = structuredClone(PLAN_OUTPUT_SCHEMA) as {
    properties: { blockWeeks: { description: string }; days: { items: { properties: { exercises: { items: { required: string[]; properties: Record<string, unknown> } } } } } };
  };
  s.properties.blockWeeks.description = "Training weeks before each deload week: 6.";
  const ex = s.properties.days.items.properties.exercises.items;
  ex.properties.role = { type: "string", enum: [...ROLES] };
  ex.properties.progression = { type: "string", enum: [...PROGRESSION_MODES] };
  ex.required = [...ex.required, "role", "progression"];
  return s as unknown as Record<string, unknown>;
}

/**
 * Carry the model's roles and progression modes onto the program (matched by exercise id within
 * each day, so dropped exercises don't shift them) and apply the six-week block.
 */
export function applyEngineFields(program: Program, raw: unknown): Program {
  const days = (raw && typeof raw === "object" && Array.isArray((raw as { days?: unknown }).days) ? (raw as { days: unknown[] }).days : []) as Array<{ exercises?: unknown }>;
  return {
    ...program,
    blockWeeks: DEFAULT_BLOCK_WEEKS,
    days: program.days.map((day, i) => {
      const items = Array.isArray(days[i]?.exercises) ? (days[i]!.exercises as Array<Record<string, unknown>>) : [];
      return {
        ...day,
        exercises: day.exercises.map((e) => {
          const src = items.find((x) => x && x.exerciseId === e.exerciseId);
          const role = ROLES.includes(src?.role as ExerciseRole) ? (src!.role as ExerciseRole) : null;
          const progression = PROGRESSION_MODES.includes(src?.progression as ProgressionMode) ? (src!.progression as ProgressionMode) : null;
          return { ...e, ...(role ? { role } : {}), ...(progression ? { progression } : {}) };
        }),
      };
    }),
  };
}

/**
 * Rules that depend on the lifter's programming preferences (the superset style). Everything
 * else — the request and the engine's audit for the goal — is `planIssues` in `@/domain/coach`.
 */
export function preferenceIssues(program: Program, request: PlanRequestWithPrefs): PlanIssue[] {
  const p = resolvedPreferences(request);
  const issues: PlanIssue[] = [];
  if (p.supersetStyle === "mostly" && request.focus !== "hyrox") {
    for (const day of program.days) {
      const work = day.exercises.filter((e) => e.role !== "primer" && e.role !== "power" && e.supersetGroup !== "primer");
      const paired = work.filter((e) => e.supersetGroup).length;
      if (work.length >= 4 && paired < work.length / 2) {
        issues.push({ severity: "error", code: "audit", rule: "superset_style", message: `"${day.label}" should be built mostly from superset pairs (A1/A2, B1/B2…); only ${paired} of ${work.length} exercises are paired.` });
      }
    }
  }
  return issues;
}

/** Every rule an AI plan must meet: the request, the engine audit for the goal, and the preferences. */
export function aiPlanIssues(program: Program, request: PlanRequestWithPrefs, catalogue: readonly CatalogueEntry[]): PlanIssue[] {
  return [...planIssues(program, request, catalogue, { emphasis: resolvedPreferences(request).emphasis }), ...preferenceIssues(program, request)];
}
