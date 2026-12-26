/**
 * What a share card says, already formatted: built from domain records, drawn by `draw.ts`.
 * Pure (no DOM), so the wording is unit tested.
 */
import {
  PILLAR_WEIGHTS,
  displayMassValue,
  recordKind,
  formatDuration,
  tierLabel,
  type CredoScores,
  type DistanceUnit,
  type MassUnit,
  type PersonalRecord,
  type PersonalScores,
  type Pillar,
  type ScoreCategory,
} from "@/domain";
import { formatShortDistance, type WorkoutShareSnapshot } from "@/domain/coach";

/** `photo` is the ink card with a movement photo behind it (workouts only). */
export type CardVariant = "paper" | "ink" | "photo";
export type CardSize = "square" | "story";

export const CARD_DIMENSIONS: Record<CardSize, { width: number; height: number }> = {
  square: { width: 1080, height: 1080 },
  story: { width: 1080, height: 1920 },
};

export interface PrCardModel {
  kind: "pr";
  exercise: string;
  /** "225" */
  load: string;
  unit: MassUnit;
  reps: number;
  /** "262 lb" (an e1RM record) or "12 reps" (a rep record). */
  e1rm: string;
  /** The line's label: "Est. 1RM" or "Rep record". */
  metric: string;
  /** "+12 lb" / "+2 reps", or null for a first record. */
  delta: string | null;
  date: string;
}

export interface WorkoutCardModel {
  kind: "workout";
  name: string;
  date: string;
  duration: string | null;
  stats: Array<{ label: string; value: string; unit: string | null }>;
  topSets: Array<{ name: string; set: string; pr: boolean }>;
  moreExercises: number;
}

export interface ScoreCardModel {
  kind: "score";
  score: number | null;
  tier: string;
  /** The categories that count for this person, with their share of the total. */
  pillars: Array<{ pillar: ScoreCategory; label: string; score: number | null; weight: number }>;
  /** "+4 this week", or null. */
  delta: string | null;
  date: string;
}

export type CardModel = PrCardModel | WorkoutCardModel | ScoreCardModel;

export function formatCardDate(ts: number): string {
  return new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

const num = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });

export function massText(kg: number, unit: MassUnit): string {
  return num(displayMassValue(kg, unit));
}

export function prCardModel(pr: PersonalRecord, opts: { exerciseName: string; unit: MassUnit }): PrCardModel {
  const { unit } = opts;
  if (recordKind(pr) === "load") {
    return {
      kind: "pr",
      exercise: opts.exerciseName,
      load: massText(pr.set.massKg, unit),
      unit,
      reps: pr.set.reps,
      e1rm: `${massText(pr.set.massKg, unit)} ${unit}`,
      metric: "Heaviest yet",
      delta: null,
      date: formatCardDate(pr.achievedAt),
    };
  }
  if (pr.kind === "reps") {
    const more = pr.previousReps != null ? pr.set.reps - pr.previousReps : 0;
    return {
      kind: "pr",
      exercise: opts.exerciseName,
      load: massText(pr.set.massKg, unit),
      unit,
      reps: pr.set.reps,
      e1rm: `${pr.set.reps} reps`,
      metric: "Rep record",
      delta: more > 0 ? `+${more}` : null,
      date: formatCardDate(pr.achievedAt),
    };
  }
  const delta = pr.previousE1rmKg === null ? null : displayMassValue(pr.e1rmKg, unit) - displayMassValue(pr.previousE1rmKg, unit);
  return {
    kind: "pr",
    exercise: opts.exerciseName,
    load: massText(pr.set.massKg, unit),
    unit,
    reps: pr.set.reps,
    e1rm: `${num(Math.round(displayMassValue(pr.e1rmKg, unit)))} ${unit}`,
    metric: "Est. 1RM",
    delta: delta !== null && delta > 0 ? `+${num(Math.max(1, Math.round(delta)))} ${unit}` : null,
    date: formatCardDate(pr.achievedAt),
  };
}

function setText(best: WorkoutShareSnapshot["exercises"][number]["best"], mass: MassUnit, distance: DistanceUnit): string {
  if (!best) return "";
  const load = best.massKg > 0 ? `${massText(best.massKg, mass)} ${mass}` : "";
  if (best.reps) return load ? `${load} × ${best.reps}` : `${best.reps} reps`;
  if (best.distanceM) return load ? `${load} × ${formatShortDistance(best.distanceM, distance)}` : formatShortDistance(best.distanceM, distance);
  if (best.durationS) return load ? `${load} · ${formatDuration(best.durationS)}` : formatDuration(best.durationS);
  return load;
}

export function workoutCardModel(snapshot: WorkoutShareSnapshot, maxSets = 6): WorkoutCardModel {
  const { mass, distance } = snapshot.units;
  const minutes = snapshot.durationS ? Math.round(snapshot.durationS / 60) : null;
  const volume = Math.round(displayMassValue(snapshot.volumeKg, mass));
  // The lifts worth showing: PRs, then loaded work, then the rest (primers, holds).
  const rank = (e: WorkoutShareSnapshot["exercises"][number]) => (e.pr ? 2 : 0) + ((e.best?.massKg ?? 0) > 0 ? 1 : 0);
  const ordered = [...snapshot.exercises].sort((a, b) => rank(b) - rank(a));
  const shown = ordered.slice(0, maxSets);
  return {
    kind: "workout",
    name: snapshot.name,
    date: formatCardDate(snapshot.startedAt),
    duration: minutes ? `${minutes} min` : null,
    stats: [
      { label: "Volume", value: volume.toLocaleString("en-US"), unit: mass },
      { label: "Sets", value: String(snapshot.sets), unit: null },
      ...(minutes ? [{ label: "Minutes", value: String(minutes), unit: null }] : []),
      { label: snapshot.prCount === 1 ? "PR" : "PRs", value: String(snapshot.prCount), unit: null },
    ],
    // Most interesting first (the card shows as many as fit); session order within each group.
    topSets: shown.map((e) => ({ name: e.name, set: setText(e.best, mass, distance), pr: e.pr })),
    moreExercises: Math.max(0, snapshot.exercises.length - shown.length),
  };
}

const PILLAR_LABEL: Record<ScoreCategory, string> = {
  strength: "Strength",
  cardio: "Cardio",
  stability: "Stability",
  nutrition: "Protein",
  sleep: "Sleep",
  mind: "Mind",
  steps: "Steps",
  alcohol: "Alcohol",
};

export function scoreCardModel(scores: CredoScores | PersonalScores, opts: { delta?: number | null } = {}): ScoreCardModel {
  const personal = "enabled" in scores ? scores : null;
  const order: ScoreCategory[] = personal ? personal.enabled : ["strength", "cardio", "stability", "nutrition"];
  const d = opts.delta ?? null;
  return {
    kind: "score",
    score: scores.credo,
    tier: scores.credo === null ? "Not scored yet" : (scores.label || tierLabel(scores.credo, "credo")),
    pillars: order.map((p) => ({
      pillar: p,
      label: PILLAR_LABEL[p],
      score: personal ? personal.categories[p].score : scores.pillars[p as Pillar].score,
      weight: personal ? personal.shares[p] : PILLAR_WEIGHTS[p as Pillar],
    })),
    delta: d !== null && d !== 0 ? `${d > 0 ? "+" : "−"}${Math.abs(Math.round(d))} this week` : null,
    date: formatCardDate(scores.asOf),
  };
}
