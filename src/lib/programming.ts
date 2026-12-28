/**
 * Plain-language helpers that put the strength engine's decisions on screen: labels for roles
 * and progression modes, per-set target text, block position lines, the preference choices
 * (split / emphasis / rep range / supersets), volume rows and the contributors to a muscle.
 *
 * View glue only (copy, labels, choice lists): the decisions behind them — preference defaults,
 * band status, contributors, audit context, plan changes, ladder moves and next targets — live in
 * `src/domain/engine/plan-preferences.ts` and `plan-analysis.ts`.
 */
import {
  ALL_MUSCLE_GROUPS,
  METCON_RUNS,
  MUSCLE_GROUP_BY_ID,
  REP_RANGES,
  SPLITS_FOR_DAYS,
  describeProgression,
  formatAmount,
  formatMetres,
  formatRange,
  formatMass,
  raceWeek,
  rirPhrase,
  splitFor,
  type BandStatus,
  type DeloadStatus,
  type ExerciseDefinition,
  type ExerciseRole,
  type LayoffState,
  type MassUnit,
  type MetconRun,
  type MuscleGroup,
  type PlanDays,
  type ProgressionMode,
  type RaceSessions,
  type RepRangePreference,
  type SplitPreference,
  type SupersetStyle,
  type TrainingEmphasis,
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
  metcon: "Metcon",
};

/** The short name of a progression mode ("Double progression"), from the domain's description. */
export function progressionName(mode: ProgressionMode): string {
  return describeProgression(mode).split(":")[0]!;
}

/** The description without its name ("add reps at the same load…"), for a "Name — line" layout. */
export function progressionLine(mode: ProgressionMode): string {
  const t = describeProgression(mode);
  const i = t.indexOf(":");
  const rest = i >= 0 ? t.slice(i + 1).trim() : t;
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

type Tracking = ExerciseDefinition["tracking"] | undefined;

/** The effort of a built exercise's working sets ("1–2 in reserve", the most common target), or null. */
export function prescriptionEffort(e: Pick<WorkoutExercise, "sets">): string | null {
  const rirs = e.sets.filter((s) => s.kind === "working").map((s) => s.targetRir).filter((r): r is number => r != null);
  return rirs.length > 0 ? rirPhrase(mode(rirs)) : null;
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

/** "10–12" for a list of rep targets, "12" when they agree, "1 km" for a run. */
function targetSpan(reps: readonly number[], tracking: Tracking): string {
  return formatAmount(Math.min(...reps), Math.max(...reps), tracking);
}

/**
 * The one-line prescription of a built workout exercise, as a lifter says it: sets × today's
 * rep targets · load — "4 × 10–12 · 110 lb", "1 × 5 + 3 × 7 · 225 lb", "3 × 8", "2 × 20 s",
 * "3 × 8–10 · 20 lb / hand". The span is today's per-set targets (the engine allows for fatigue
 * set to set), not the plan's rep range; the load is the prescribed one (`recommendedKg`), so
 * the line does not follow loads typed into the sets. The one way a prescription is stated: the
 * Train hub, the preview, Change session, the logger's exercise header, the session detail and
 * the exercise page's "Next time". Per-set detail lives only in the set rows.
 */
export function prescriptionLine(
  e: Pick<WorkoutExercise, "sets" | "progression" | "target" | "recommendedKg">,
  unit: MassUnit,
  def?: Pick<ExerciseDefinition, "tracking" | "perSide">,
): string {
  const tracking = def?.tracking;
  const working = e.sets.filter((s) => s.kind === "working");
  const reps = working.map((s) => s.targetReps ?? s.reps ?? s.durationS ?? s.distanceM ?? e.target.repMin);
  // The prescribed number of sets: a finished session keeps only the sets that were checked off.
  const n = Math.max(working.length, e.target.sets);
  let text: string;
  if (working.length === 0) text = `${e.target.sets} × ${formatAmount(e.target.repMin, e.target.repMax, tracking)}`;
  else if (e.progression === "top_set" && n > 1) text = `1 × ${targetSpan(reps.slice(0, 1), tracking)} + ${n - 1} × ${targetSpan(working.length > 1 ? reps.slice(1) : reps, tracking)}`;
  else text = `${n} × ${targetSpan(reps, tracking)}`;
  const kg = e.recommendedKg != null && e.recommendedKg > 0 ? e.recommendedKg : working[0]?.massKg;
  if (kg == null || kg <= 0) return text;
  return `${text} · ${formatMass(kg, unit)}${def?.perSide ? " / hand" : ""}`;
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

/** How training blocks and deloads work, in one paragraph (program detail, the block sheet). */
export const BLOCKS_EXPLAINER =
  "Six training weeks at 1–2 reps in reserve, then a deload week (about half the sets at ~90% loads). A light week resets the count, and a deload is skipped when the weeks before it were light — Credo says why whenever it moves one.";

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

/** "3 pairs · 2 straight", "5 lifts · 4-round metcon" — the session's superset structure at a glance; null with no supersets. */
export function supersetStructure(exercises: ReadonlyArray<{ supersetGroup?: string | null; role?: string | null; sets?: number | readonly unknown[] }>): string | null {
  let pairs = 0;
  let tris = 0;
  let straight = 0;
  let rounds = 0;
  let i = 0;
  while (i < exercises.length) {
    const first = exercises[i]!;
    const g = first.supersetGroup;
    let j = i + 1;
    if (g) while (j < exercises.length && exercises[j]!.supersetGroup === g) j++;
    const n = j - i;
    if (n === 1) straight++;
    else if (first.role === "metcon") rounds = typeof first.sets === "number" ? first.sets : (first.sets?.length ?? 0);
    else if (n === 2) pairs++;
    else tris++;
    i = j;
  }
  if (pairs + tris + rounds === 0) return null;
  const parts: string[] = [];
  if (rounds) {
    const lifts = exercises.filter((e) => e.role !== "metcon").length;
    return [lifts > 0 ? `${lifts} ${lifts === 1 ? "lift" : "lifts"}` : null, `${rounds}-round metcon`].filter(Boolean).join(" · ");
  }
  if (pairs) parts.push(`${pairs} ${pairs === 1 ? "pair" : "pairs"}`);
  if (tris) parts.push(`${tris} ${tris === 1 ? "tri-set" : "tri-sets"}`);
  if (straight) parts.push(`${straight} straight`);
  return parts.join(" · ");
}

// ───────────────────────────── preferences ─────────────────────────────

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
  const auto = splitFor(days, "auto");
  const out: SplitChoice[] = [
    {
      value: "auto",
      title: "Let Credo choose",
      line: `Recommended for ${days} days: ${splitTitle(auto.split, days)}.`,
      days: auto.days.map((d) => d.label),
    },
  ];
  for (const s of SPLITS_FOR_DAYS[days]) {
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

/** The kinds of week a race plan can be (they take the place of the split). */
export const RACE_SESSION_CHOICES: ReadonlyArray<{ value: RaceSessions; title: string; line: string }> = [
  { value: "mixed", title: "Mixed", line: "Strength days and metcons in turn." },
  { value: "strength", title: "Strength", line: "Heavy lifts, then two race stations to finish." },
  { value: "metcon", title: "Metcon", line: "One lift, then rounds of 2–3 stations." },
];

/** The run that opens each round of a metcon, named as the lifter picks it. */
export const METCON_RUN_CHOICES: ReadonlyArray<{ value: MetconRun; title: string }> = METCON_RUNS.map((m) => ({ value: m, title: m === 0 ? "No run" : formatMetres(m) }));

/** The days of a race week ("Strength A · Metcon · Strength B"). */
export function raceDays(days: PlanDays, sessions: RaceSessions): string[] {
  return raceWeek(days, sessions).map((d) => d.label);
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
  return formatRange(a, b);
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

// ───────────────────────────── ladders ─────────────────────────────

/** What one set of an exercise is worth to a muscle: "1 (main muscle)", "½ (helper)", "¼ (helper, metcon)". */
export function creditText({ credit, metcon }: { credit: number; metcon?: boolean }): string {
  const main = credit === (metcon ? 0.5 : 1);
  const worth = credit === 1 ? "1" : credit === 0.5 ? "½" : "¼";
  return `${worth} (${main ? "main muscle" : "helper"}${metcon ? ", metcon" : ""})`;
}
