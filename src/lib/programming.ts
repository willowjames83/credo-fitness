/**
 * Plain-language helpers that put the strength engine's decisions on screen: labels for roles
 * and progression modes, per-set target text, block position lines, the preference choices
 * (split / emphasis / rep range / supersets), volume rows and the contributors to a muscle.
 *
 * Pure (no React, no storage). Candidates to move into `src/domain` once the domain polish pass
 * lands its shared formatter and preference-summary helpers.
 */
import {
  ALL_MUSCLE_GROUPS,
  MUSCLE_GROUP_BY_ID,
  REP_RANGES,
  ageFrom,
  creditSets,
  currentBodyMassKg,
  defaultRepRange,
  emphasisForGoal,
  formatMass,
  getExercise,
  inferRole,
  isLive,
  recommendSets,
  repRangeFor,
  rirPhrase,
  splitFor,
  supersetStyleOf,
  zeroMuscles,
  type AuditContext,
  type CustomExercise,
  type DeloadStatus,
  type ExerciseDefinition,
  type ExerciseRole,
  type LayoffState,
  type MassUnit,
  type MuscleGroup,
  type Preferences,
  type Program,
  type ProgramDay,
  type ProgramExercise,
  type ProgressionMode,
  type RepRangePreference,
  type SetsRecommendation,
  type SplitPreference,
  type SupersetStyle,
  type TrainingEmphasis,
  type TrainingGoal,
  type UserData,
  type WorkoutExercise,
  type WorkoutSet,
} from "@/domain";

// ───────────────────────────── labels ─────────────────────────────

export const ROLE_LABEL: Record<ExerciseRole, string> = {
  primer: "Primer",
  power: "Power",
  main: "Main lift",
  secondary: "Secondary",
  accessory: "Accessory",
  core: "Core",
  carry: "Carry",
};

export const PROGRESSION_LABEL: Record<ProgressionMode, { name: string; line: string }> = {
  linear: { name: "Linear", line: "Hit every set and the load goes up next time." },
  double: { name: "Reps, then load", line: "Add reps up to the top of the range, then add weight." },
  top_set: { name: "Top set + back-offs", line: "One heavy top set, then back-off sets at about 90%." },
  reps_to_load: { name: "Reps, then a harder version", line: "Add reps, then move up a variation or add load." },
  time_distance: { name: "A little longer each time", line: "Add 5 s or 5 m a session up to the cap." },
};

/** "8" or "8–12" — never a degenerate "8–8". */
export function rangeText(min: number, max: number): string {
  return min === max ? `${min}` : `${Math.min(min, max)}–${Math.max(min, max)}`;
}

type Tracking = ExerciseDefinition["tracking"] | undefined;

function unitSuffix(tracking: Tracking): string {
  return tracking === "duration" ? " s" : tracking === "carry" ? " m" : "";
}

/** Rep targets of a list of sets: "3 × 8", "9, 9, 8", "45 s × 3". */
export function repsText(reps: readonly number[], tracking?: Tracking): string {
  if (reps.length === 0) return "";
  const u = unitSuffix(tracking);
  if (reps.every((r) => r === reps[0])) return `${reps.length} × ${reps[0]}${u}`;
  return `${reps.join(", ")}${u}`;
}

export interface SetPlanSummary {
  /** "1 × 5 + 3 × 7", "3 × 8", "9, 9, 8". */
  text: string;
  /** "1–2 in reserve" (the most common target), null when unknown. */
  effort: string | null;
  topSet: boolean;
}

/** The working-set prescription of a built workout exercise, from its per-set targets. */
export function setPlanSummary(e: Pick<WorkoutExercise, "sets" | "progression" | "target">, tracking?: Tracking): SetPlanSummary {
  const working = e.sets.filter((s) => s.kind === "working");
  const reps = working.map((s) => s.targetReps ?? s.reps ?? s.durationS ?? s.distanceM ?? e.target.repMin);
  const rirs = working.map((s) => s.targetRir).filter((r): r is number => r != null);
  const effort = rirs.length > 0 ? rirPhrase(mode(rirs)) : null;
  const topSet = e.progression === "top_set" && working.length > 1;
  if (working.length === 0) {
    return { text: `${e.target.sets} × ${rangeText(e.target.repMin, e.target.repMax)}${unitSuffix(tracking)}`, effort, topSet: false };
  }
  if (topSet) {
    return { text: `1 × ${reps[0]}${unitSuffix(tracking)} + ${repsText(reps.slice(1), tracking)}`, effort, topSet };
  }
  return { text: repsText(reps, tracking), effort, topSet };
}

function mode(xs: readonly number[]): number {
  const counts = new Map<number, number>();
  for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]![0];
}

/** "Top set" / "Back-off" / null for a working set of a top-set exercise. */
export function setKindLabel(e: Pick<WorkoutExercise, "sets" | "progression">, set: WorkoutSet): string | null {
  if (set.kind !== "working" || e.progression !== "top_set") return null;
  const working = e.sets.filter((s) => s.kind === "working");
  if (working.length < 2) return null;
  return working[0]!.id === set.id ? "Top set" : "Back-off";
}

/** "Aim 8 · 1–2 in reserve" for one set, or null when the set has no targets. */
export function setTargetText(set: Pick<WorkoutSet, "targetReps" | "targetRir">, tracking?: Tracking): string | null {
  const parts: string[] = [];
  if (set.targetReps != null) parts.push(`Aim ${set.targetReps}${unitSuffix(tracking)}`);
  if (set.targetRir != null) parts.push(rirPhrase(set.targetRir));
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** "185 lb × 8, 8, 7" style load and reps for a plan line. */
export function loadAndReps(massKg: number | null | undefined, reps: readonly number[], unit: MassUnit, tracking?: Tracking, perSide?: boolean): string {
  const r = repsText(reps, tracking);
  if (massKg == null || massKg <= 0) return r;
  return `${formatMass(massKg, unit)}${perSide ? "/hand" : ""} · ${r}`;
}

// ───────────────────────────── block position ─────────────────────────────

export interface BlockLine {
  /** "Week 4 of 6", "Deload week". */
  title: string;
  /** "Deload in 3 weeks", "Deload next week", "Back to training next week". */
  line: string;
  isDeload: boolean;
  /** The engine's own explanation (why a deload moved, was skipped, or is due). */
  detail: string;
  /** A deload was moved, skipped or brought forward — worth showing `detail`. */
  notable: boolean;
}

export function blockLine(s: Pick<DeloadStatus, "isDeload" | "reason" | "skipped" | "weekInBlock" | "weeksUntilDeload" | "blockWeeks" | "detail">): BlockLine | null {
  if (s.blockWeeks <= 0) return null;
  if (s.isDeload) {
    return {
      title: "Deload week",
      line: s.reason === "scheduled" ? `After ${s.blockWeeks} weeks of training` : "Brought forward",
      isDeload: true,
      detail: s.detail,
      notable: s.reason !== "scheduled",
    };
  }
  const week = typeof s.weekInBlock === "number" ? s.weekInBlock : s.blockWeeks;
  const left = s.weeksUntilDeload;
  return {
    title: `Week ${week} of ${s.blockWeeks}`,
    line: left <= 1 ? "Deload next week" : `Deload in ${left} weeks`,
    isDeload: false,
    detail: s.detail,
    notable: s.skipped != null,
  };
}

/** The deload week, said positively. */
export const DELOAD_EXPLAINER =
  "This week you train lighter on purpose: about half the sets at ~90% of your normal loads, stopping with 4+ reps in reserve. Fatigue drops, the strength you built stays, and next week the new block starts a little above the last one.";

/** "Welcome back" text for a layoff, or null. */
export function layoffMessage(l: Pick<LayoffState, "tier" | "gapDays" | "loadCut" | "firstWeek" | "restartBlock">): string | null {
  if (l.tier === "none" || !l.firstWeek) return null;
  const cut = Math.round(l.loadCut * 100);
  return `Welcome back — ${l.gapDays} days since your last session. This week starts about ${cut}% lighter, with one set fewer and 2–3 reps in reserve, then builds back up.${l.restartBlock ? " The six-week block starts again." : ""}`;
}

// ───────────────────────────── supersets ─────────────────────────────

/** "3 pairs · 2 straight" — the session's superset structure at a glance; null with no supersets. */
export function supersetStructure(exercises: ReadonlyArray<{ supersetGroup?: string | null }>): string | null {
  let pairs = 0;
  let tris = 0;
  let straight = 0;
  let i = 0;
  while (i < exercises.length) {
    const g = exercises[i]!.supersetGroup;
    let j = i + 1;
    if (g) while (j < exercises.length && exercises[j]!.supersetGroup === g) j++;
    const n = j - i;
    if (n === 1) straight++;
    else if (n === 2) pairs++;
    else tris++;
    i = j;
  }
  if (pairs + tris === 0) return null;
  const parts: string[] = [];
  if (pairs) parts.push(`${pairs} ${pairs === 1 ? "pair" : "pairs"}`);
  if (tris) parts.push(`${tris} ${tris === 1 ? "tri-set" : "tri-sets"}`);
  if (straight) parts.push(`${straight} straight`);
  return parts.join(" · ");
}

// ───────────────────────────── preferences ─────────────────────────────

export type PlanDays = 2 | 3 | 4;

export interface PlanPrefs {
  daysPerWeek: PlanDays;
  sessionMinutes: Preferences["sessionMinutes"];
  split: SplitPreference;
  emphasis: TrainingEmphasis;
  repRange: RepRangePreference;
  supersetStyle: SupersetStyle;
}

export const PLAN_DAYS: readonly PlanDays[] = [2, 3, 4];
export const SESSION_MINUTES: ReadonlyArray<Preferences["sessionMinutes"]> = [30, 45, 60, 75, 90];

const SPLIT_LINES: Record<Exclude<SplitPreference, "auto">, string> = {
  full_body: "Every session trains the whole body — the most practice per lift.",
  upper_lower: "Alternate upper- and lower-body days.",
  push_pull: "Pressing with squats and lunges; pulling with hinges.",
  push_pull_legs: "One day each for pushing, pulling and legs.",
};

export interface SplitChoice {
  value: SplitPreference;
  title: string;
  line: string;
  days: string[];
}

/** The splits that are valid for a day count, recommended first. */
export function splitChoices(days: PlanDays): SplitChoice[] {
  const order: Record<PlanDays, Array<Exclude<SplitPreference, "auto">>> = {
    2: ["full_body", "upper_lower", "push_pull"],
    3: ["full_body", "push_pull_legs", "upper_lower"],
    4: ["upper_lower", "push_pull", "full_body", "push_pull_legs"],
  };
  const auto = splitFor(days, "auto");
  const out: SplitChoice[] = [
    {
      value: "auto",
      title: "Let Credo choose",
      line: `Recommended for ${days} days: ${splitTitle(auto.split, days)}.`,
      days: auto.days.map((d) => d.label),
    },
  ];
  for (const s of order[days]) {
    const plan = splitFor(days, s);
    out.push({ value: s, title: splitTitle(s, days), line: SPLIT_LINES[s], days: plan.days.map((d) => d.label) });
  }
  return out;
}

export function splitTitle(split: Exclude<SplitPreference, "auto">, days: number): string {
  switch (split) {
    case "full_body":
      return `Full body ×${days}`;
    case "upper_lower":
      return days === 3 ? "Upper / Lower / Full" : days === 4 ? "Upper / Lower ×2" : "Upper / Lower";
    case "push_pull":
      return days === 4 ? "Push / Pull ×2" : days === 3 ? "Push / Pull / Full" : "Push / Pull";
    case "push_pull_legs":
      return days === 4 ? "Push / Pull / Legs + Full" : days === 2 ? "Push / Pull" : "Push / Pull / Legs";
  }
}

/** A split that is not valid for the new day count falls back to "auto". */
export function validSplit(split: SplitPreference, days: PlanDays): SplitPreference {
  return splitChoices(days).some((c) => c.value === split) ? split : "auto";
}

export const EMPHASIS_CHOICES: ReadonlyArray<{ value: TrainingEmphasis; title: string; line: string }> = [
  { value: "strength", title: "Strength", line: "Heavier main lifts, an extra main set and longer rests; volume near the low end of your band." },
  { value: "hypertrophy", title: "Hypertrophy", line: "More weekly sets per muscle (near the top of your band) and reps-then-load progression." },
  { value: "balanced", title: "Balanced", line: "The middle of your volume band, with moderate rests." },
];

export const REP_RANGE_CHOICES: ReadonlyArray<{ value: RepRangePreference; title: string; line: string }> = [
  { value: "4-6", title: "4–6", line: "Heavy. Best for strength." },
  { value: "7-12", title: "7–12", line: "The all-rounder." },
  { value: "8-15", title: "8–15", line: "Lighter loads, more reps." },
];

/** "Accessories 8–12" for a compound range preference. */
export function accessoryRange(r: RepRangePreference): string {
  const [a, b] = REP_RANGES[r].accessory;
  return rangeText(a, b);
}

export const SUPERSET_CHOICES: ReadonlyArray<{ value: SupersetStyle; title: string; line: string }> = [
  { value: "none", title: "None", line: "Every exercise on its own, with full rest." },
  { value: "some", title: "Some", line: "Accessories paired with their opposite (curls with pushdowns)." },
  {
    value: "mostly",
    title: "Mostly",
    line: "The session runs as A1/A2 pairs: 30 s between partners, then the pair's rest. Shorter sessions, or more volume in the same time.",
  },
];

/** The lifter's plan preferences with the engine's defaults filled in. */
export function planPrefsOf(prefs: Partial<Preferences> | null | undefined, goal: TrainingGoal): PlanPrefs {
  const emphasis = prefs?.emphasis ?? emphasisForGoal(goal);
  const days = Math.min(4, Math.max(2, prefs?.daysPerWeek ?? 3)) as PlanDays;
  return {
    daysPerWeek: days,
    sessionMinutes: prefs?.sessionMinutes ?? 60,
    split: validSplit(prefs?.split ?? "auto", days),
    emphasis,
    repRange: prefs?.repRange ?? defaultRepRange(emphasis),
    supersetStyle: supersetStyleOf({ supersetStyle: prefs?.supersetStyle ?? null, enableSupersets: prefs?.enableSupersets ?? false }),
  };
}

/**
 * The rep range to keep when the emphasis changes: a range the lifter left at the old emphasis's
 * default follows the new default; a range they chose stays.
 */
export function defaultRepRangeFor(current: Pick<PlanPrefs, "emphasis" | "repRange">, emphasis: TrainingEmphasis): RepRangePreference {
  return current.repRange === defaultRepRange(current.emphasis) ? defaultRepRange(emphasis) : current.repRange;
}

/** The preference fields to write for a form's answers (keeps `enableSupersets` consistent). */
export function prefsPatch(p: PlanPrefs): Pick<Preferences, "daysPerWeek" | "sessionMinutes" | "split" | "emphasis" | "repRange" | "supersetStyle" | "enableSupersets"> {
  return {
    daysPerWeek: p.daysPerWeek,
    sessionMinutes: p.sessionMinutes,
    split: p.split,
    emphasis: p.emphasis,
    repRange: p.repRange,
    supersetStyle: p.supersetStyle,
    enableSupersets: p.supersetStyle !== "none",
  };
}

// ───────────────────────────── volume ─────────────────────────────

const REGION_ORDER = ["chest", "back", "shoulders", "arms", "legs", "core"] as const;

/** Muscles sorted by body region (chest, back, shoulders, arms, legs, core), then catalogue order. */
export function musclesByRegion(): MuscleGroup[] {
  return [...ALL_MUSCLE_GROUPS].sort((a, b) => {
    const ra = REGION_ORDER.indexOf((MUSCLE_GROUP_BY_ID.get(a)?.region ?? "core") as (typeof REGION_ORDER)[number]);
    const rb = REGION_ORDER.indexOf((MUSCLE_GROUP_BY_ID.get(b)?.region ?? "core") as (typeof REGION_ORDER)[number]);
    return ra - rb || ALL_MUSCLE_GROUPS.indexOf(a) - ALL_MUSCLE_GROUPS.indexOf(b);
  });
}

export type BandStatus = "below" | "in" | "above" | "excluded";

export function bandStatus(sets: number, min: number, max: number, excluded = false): BandStatus {
  if (excluded || max <= 0) return "excluded";
  if (sets < min - 0.25) return "below";
  if (sets > max + 0.25) return "above";
  return "in";
}

export const BAND_STATUS_LABEL: Record<BandStatus, string> = {
  below: "Below",
  in: "In band",
  above: "Above",
  excluded: "Left out",
};

/** "12" or "12.5" hard sets. */
export function setsNumber(n: number): string {
  const r = Math.round(n * 2) / 2;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

export interface Contributor {
  exerciseId: string;
  name: string;
  dayLabel: string;
  sets: number;
  /** 1 primary, 0.5 secondary (or a hinge's back). */
  credit: number;
  hardSets: number;
}

/** Which exercises of a plan's week give a muscle its hard sets (primer and power excluded). */
export function contributors(program: Pick<Program, "days">, muscle: MuscleGroup, custom?: readonly CustomExercise[]): Contributor[] {
  const out: Contributor[] = [];
  for (const day of program.days) {
    day.exercises.forEach((pe, i) => {
      const def = getExercise(pe.exerciseId, custom);
      if (!def) return;
      const role = pe.role ?? inferRole(day.exercises, i, custom);
      if (role === "primer" || role === "power") return;
      const m = zeroMuscles();
      creditSets(m, def, 1);
      const credit = m[muscle];
      if (credit > 0) out.push({ exerciseId: def.id, name: def.name, dayLabel: day.label, sets: pe.sets, credit, hardSets: credit * pe.sets });
    });
  }
  return out.sort((a, b) => b.hardSets - a.hardSets);
}

/** Audit context for the current lifter (their goal and level, even when viewing a library plan). */
export function auditContextFor(data: Pick<UserData, "profile" | "preferences" | "customExercises">, now: number, equipment?: AuditContext["equipment"]): AuditContext {
  const goal = data.profile?.goal ?? "general_fitness";
  return {
    goal,
    experience: data.profile?.experience ?? "beginner",
    emphasis: data.preferences?.emphasis ?? emphasisForGoal(goal),
    focusMuscles: data.preferences?.focusMuscles ?? [],
    excludeMuscles: data.preferences?.excludeMuscles ?? [],
    sessionMinutes: data.preferences?.sessionMinutes,
    age: data.profile ? ageFrom(data.profile.birthYear, now) : undefined,
    custom: data.customExercises,
    equipment,
  };
}

// ───────────────────────────── plan changes ─────────────────────────────

/** One line on what a regenerated plan changed: exercises in and out, and the weekly sets. */
export function planChanges(before: Pick<Program, "days">, after: Pick<Program, "days">, custom?: readonly CustomExercise[]): string {
  const ids = (p: Pick<Program, "days">) => p.days.flatMap((d) => d.exercises.map((e) => e.exerciseId));
  const a = new Set(ids(before));
  const b = new Set(ids(after));
  const added = [...b].filter((x) => !a.has(x));
  const removed = [...a].filter((x) => !b.has(x));
  const sets = (p: Pick<Program, "days">) => p.days.reduce((n, d) => n + d.exercises.reduce((m, e) => m + e.sets, 0), 0);
  const name = (id: string) => getExercise(id, custom)?.name ?? id;
  const parts: string[] = [];
  if (added.length) parts.push(`In: ${added.slice(0, 3).map(name).join(", ")}${added.length > 3 ? ` +${added.length - 3}` : ""}`);
  if (removed.length) parts.push(`Out: ${removed.slice(0, 3).map(name).join(", ")}${removed.length > 3 ? ` +${removed.length - 3}` : ""}`);
  const sa = sets(before);
  const sb = sets(after);
  parts.push(sa === sb ? `${sb} sets a week, unchanged` : `${sa} → ${sb} sets a week`);
  if (before.days.length !== after.days.length) parts.unshift(`${before.days.length} → ${after.days.length} days`);
  return added.length === 0 && removed.length === 0 && sa === sb && before.days.length === after.days.length ? "Same exercises and sets — loads and targets refreshed." : parts.join(" · ");
}

// ───────────────────────────── ladders ─────────────────────────────

export interface LadderMove {
  direction: "up" | "down";
  from: string;
  to: string;
}

/**
 * A bodyweight ladder move between the planned exercise and today's: the engine swaps the rung
 * itself, so the program day still names the planned one.
 */
export function ladderMove(day: ProgramDay | undefined, index: number, exerciseId: string, custom?: readonly CustomExercise[]): LadderMove | null {
  const planned = day?.exercises[index];
  if (!planned || planned.exerciseId === exerciseId) return null;
  const def = getExercise(planned.exerciseId, custom);
  const ladder = def?.ladder;
  if (!ladder) return null;
  const a = ladder.indexOf(planned.exerciseId);
  const b = ladder.indexOf(exerciseId);
  if (a < 0 || b < 0) return null;
  return { direction: b > a ? "up" : "down", from: def!.name, to: getExercise(exerciseId, custom)?.name ?? exerciseId };
}

// ───────────────────────────── next target for one exercise ─────────────────────────────

export interface NextTarget {
  rec: SetsRecommendation;
  role: ExerciseRole;
  /** True when the role, range and sets come from the active program. */
  inPlan: boolean;
}

/**
 * The engine's next prescription for one exercise for this lifter: from the active program when
 * it (or a rung of its ladder) is in it, else with the exercise's defaults and an inferred role.
 */
export function nextTargetFor(data: UserData, def: ExerciseDefinition, now: number): NextTarget {
  const program = data.programs.find((p) => p.id === data.programState?.activeProgramId && isLive(p));
  const family = new Set([def.id, ...(def.ladder ?? [])]);
  let found: { pe: ProgramExercise; role: ExerciseRole } | null = null;
  for (const d of program?.days ?? []) {
    const i = d.exercises.findIndex((e) => family.has(e.exerciseId));
    if (i >= 0) {
      found = { pe: d.exercises[i]!, role: d.exercises[i]!.role ?? inferRole(d.exercises, i, data.customExercises) };
      break;
    }
  }
  const role: ExerciseRole = found?.role ?? (def.tracking === "duration" ? "core" : def.tracking === "carry" ? "carry" : def.compound ? "secondary" : "accessory");
  const goal = data.profile?.goal ?? "general_fitness";
  const emphasis = data.preferences?.emphasis ?? emphasisForGoal(goal);
  const gym = data.gymProfiles.find((g) => g.id === data.preferences?.activeGymProfileId && isLive(g));
  const age = data.profile ? ageFrom(data.profile.birthYear, now) : undefined;
  const range = found ? { repMin: found.pe.repMin, repMax: found.pe.repMax } : repRangeFor(def, { repRange: data.preferences?.repRange ?? defaultRepRange(emphasis), role, age });
  const rec = recommendSets(def, {
    workouts: data.workouts.filter((w) => w.status === "completed"),
    benchmarks: data.benchmarkResults,
    profile: data.profile ?? { sex: "male", experience: "beginner", goal, birthYear: 1985 },
    bodyMassKg: currentBodyMassKg(data, now),
    asOf: now,
    unit: data.profile?.units.mass ?? "kg",
    target: range,
    custom: data.customExercises,
    role,
    progression: found && found.pe.exerciseId === def.id ? (found.pe.progression ?? null) : null,
    emphasis,
    sets: found?.pe.sets ?? def.defaults.sets,
    equipment: gym?.equipment,
    targetRir: found?.pe.targetRir ?? null,
  });
  return { rec, role, inPlan: !!found };
}
