/**
 * The lifter's programming preferences as the plan forms edit them: the day counts and session
 * lengths the generator supports, the splits valid for a day count, defaults filled in from the
 * goal, and the patch to store. Wording for the choices lives with the screens.
 */
import type {
  MetconRun,
  Preferences,
  RaceSessions,
  RepRangePreference,
  SplitPreference,
  SupersetStyle,
  TrainingEmphasis,
  TrainingGoal,
} from "../types";
import { DEFAULT_METCON_RUN, DEFAULT_RACE_SESSIONS } from "./metcon";
import { emphasisForGoal } from "./roles";
import { supersetStyleOf } from "./supersets";
import { defaultRepRange } from "./weights";

export type PlanDays = 2 | 3 | 4;

export interface PlanPrefs {
  daysPerWeek: PlanDays;
  sessionMinutes: Preferences["sessionMinutes"];
  split: SplitPreference;
  emphasis: TrainingEmphasis;
  repRange: RepRangePreference;
  supersetStyle: SupersetStyle;
  /** Race goal only: strength days, metcon days or both (takes the place of the split). */
  raceSessions: RaceSessions;
  /** Metres run between metcon rounds. */
  metconRunM: MetconRun;
}

export const PLAN_DAYS: readonly PlanDays[] = [2, 3, 4];
export const SESSION_MINUTES: ReadonlyArray<Preferences["sessionMinutes"]> = [30, 45, 60, 75, 90];

/** The splits valid for a day count, the recommended one first ("auto" is always valid too). */
export const SPLITS_FOR_DAYS: Record<PlanDays, ReadonlyArray<Exclude<SplitPreference, "auto">>> = {
  2: ["full_body", "upper_lower", "push_pull"],
  3: ["full_body", "push_pull_legs", "upper_lower"],
  4: ["upper_lower", "push_pull", "full_body", "push_pull_legs"],
};

/** A split that is not valid for the new day count falls back to "auto". */
export function validSplit(split: SplitPreference, days: PlanDays): SplitPreference {
  return split === "auto" || SPLITS_FOR_DAYS[days].includes(split) ? split : "auto";
}

/** The lifter's plan preferences with the engine's defaults filled in. */
export function planPrefsOf(
  prefs: Partial<Preferences> | null | undefined,
  goal: TrainingGoal,
): PlanPrefs {
  const emphasis = prefs?.emphasis ?? emphasisForGoal(goal);
  const days = Math.min(4, Math.max(2, prefs?.daysPerWeek ?? 3)) as PlanDays;
  return {
    daysPerWeek: days,
    sessionMinutes: prefs?.sessionMinutes ?? 60,
    split: validSplit(prefs?.split ?? "auto", days),
    emphasis,
    repRange: prefs?.repRange ?? defaultRepRange(emphasis),
    supersetStyle: supersetStyleOf({
      supersetStyle: prefs?.supersetStyle ?? null,
      enableSupersets: prefs?.enableSupersets ?? false,
    }),
    raceSessions: prefs?.raceSessions ?? DEFAULT_RACE_SESSIONS,
    metconRunM: prefs?.metconRunM ?? DEFAULT_METCON_RUN,
  };
}

/**
 * The answers to keep when the goal changes: an emphasis (and its rep range) left at the old
 * goal's default follows the new goal's; one the lifter chose stays.
 */
export function prefsForGoal(p: PlanPrefs, from: TrainingGoal, to: TrainingGoal): PlanPrefs {
  if (from === to || p.emphasis !== emphasisForGoal(from)) return p;
  const emphasis = emphasisForGoal(to);
  return { ...p, emphasis, repRange: defaultRepRangeFor(p, emphasis) };
}

/**
 * The rep range to keep when the emphasis changes: a range the lifter left at the old emphasis's
 * default follows the new default; a range they chose stays.
 */
export function defaultRepRangeFor(
  current: Pick<PlanPrefs, "emphasis" | "repRange">,
  emphasis: TrainingEmphasis,
): RepRangePreference {
  return current.repRange === defaultRepRange(current.emphasis)
    ? defaultRepRange(emphasis)
    : current.repRange;
}

/** The preference fields to write for a form's answers (keeps `enableSupersets` consistent). */
export function prefsPatch(
  p: PlanPrefs,
): Pick<
  Preferences,
  | "daysPerWeek"
  | "sessionMinutes"
  | "split"
  | "emphasis"
  | "repRange"
  | "supersetStyle"
  | "enableSupersets"
  | "raceSessions"
  | "metconRunM"
> {
  return {
    daysPerWeek: p.daysPerWeek,
    sessionMinutes: p.sessionMinutes,
    split: p.split,
    emphasis: p.emphasis,
    repRange: p.repRange,
    supersetStyle: p.supersetStyle,
    enableSupersets: p.supersetStyle !== "none",
    raceSessions: p.raceSessions,
    metconRunM: p.metconRunM,
  };
}
