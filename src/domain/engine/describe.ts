/**
 * Plain-language one-liners for the UI: a lifter's programming preferences as one sentence, and
 * what each progression mode does.
 */
import type { Preferences, ProgressionMode, TrainingGoal } from "../types";
import { formatTarget } from "./format";
import { splitFor } from "./generator";
import { emphasisForGoal } from "./roles";
import { supersetStyleOf } from "./supersets";
import { defaultRepRange } from "./weights";

const SUPERSET_TEXT = { none: "straight sets", some: "some supersets", mostly: "mostly supersets" } as const;

export type PlanPreferenceFields = Partial<Pick<Preferences, "daysPerWeek" | "sessionMinutes" | "split" | "emphasis" | "repRange" | "supersetStyle" | "enableSupersets">>;

/**
 * "Full body, 3 days, hypertrophy, 7–12 reps, mostly supersets". Unset preferences resolve the
 * way the generator resolves them (the split from the day count, the emphasis from the goal, the
 * rep range from the emphasis). `withMinutes` adds the session length ("3 × 60 min").
 */
export function describePlanPreferences(prefs: PlanPreferenceFields, opts: { goal?: TrainingGoal; withMinutes?: boolean } = {}): string {
  const days = prefs.daysPerWeek ?? 3;
  const [split, ...style] = liftingStyleParts(prefs, opts);
  const schedule = opts.withMinutes && prefs.sessionMinutes ? `${days} × ${prefs.sessionMinutes} min` : `${days} days`;
  return [split, schedule, ...style].join(", ");
}

/**
 * How someone lifts, resolved the way the generator resolves it: split, emphasis, rep range and
 * supersets, e.g. ["Full body", "balanced", "7–12 reps", "some supersets"]. The split is its own
 * name for the day count in sentence case ("Upper/lower/full", "Push/pull/legs + full").
 */
export function liftingStyleParts(prefs: PlanPreferenceFields, opts: { goal?: TrainingGoal } = {}): [string, string, string, string] {
  const days = prefs.daysPerWeek ?? 3;
  const name = splitFor(days, prefs.split ?? "auto").name;
  const splitText = name.charAt(0) + name.slice(1).toLowerCase();
  const emphasis = prefs.emphasis ?? emphasisForGoal(opts.goal ?? "general_fitness");
  const range = prefs.repRange ?? defaultRepRange(emphasis);
  const [lo, hi] = range.split("-").map(Number) as [number, number];
  return [splitText, emphasis, formatTarget({ repMin: lo, repMax: hi }), SUPERSET_TEXT[supersetStyleOf(prefs)]];
}

const PROGRESSION_TEXT: Record<ProgressionMode, string> = {
  linear: "Linear: hit every rep and the load goes up next time; miss and you repeat it.",
  double: "Double progression: add reps at the same load until every set reaches the top of the range, then add load.",
  top_set: "Top set and back-offs: one heavy set at the day's target, then lighter back-off sets; beat the target and the load goes up.",
  reps_to_load: "Reps, then harder: add reps to the top of the range, then move to a harder variation or add load.",
  time_distance: "Time or distance: hold a few seconds longer or carry a few metres further each session, then add load.",
};

/** One plain-language line on how a progression mode moves you forward. */
export function describeProgression(mode: ProgressionMode): string {
  return PROGRESSION_TEXT[mode];
}
