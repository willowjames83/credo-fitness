/**
 * The planned strength session and the week's session count, shared by Today and the Train hub so
 * both screens always show the same thing: the session as it will actually be built (rotation,
 * favourites, avoided exercises, equipment, loads) with one time estimate, and "sessions this
 * week" counted against the active program's days.
 *
 * Pure (no React): the screens memoise the calls.
 */
import {
  buildWorkout,
  estimateSessionMinutes,
  type NextSession,
  type UserData,
  type Workout,
} from "@/domain";
import { supersetStructure } from "./programming";

export interface PlannedSession {
  /** The workout Start would create (ids are preview ids). */
  workout: Workout;
  /** The one time estimate shown for it, in minutes. */
  minutes: number;
  /** "3 pairs · 2 straight" when the session is built from supersets, else null. */
  structure: string | null;
}

/** The next session as Start would build it, with its time estimate. */
export function plannedSession(data: UserData, next: NextSession, now: number): PlannedSession {
  let n = 0;
  const workout = buildWorkout(data, {
    programDay: next.day,
    program: next.program,
    week: next.week,
    isDeload: next.isDeload,
    now,
    newId: () => `preview-${++n}`,
  });
  return {
    workout,
    minutes: estimateSessionMinutes(workout.exercises, { custom: data.customExercises }),
    structure: supersetStructure(workout.exercises),
  };
}

/**
 * Strength sessions planned per week: the active program's days (a 4-day library program means
 * four, whatever the onboarding answer was), else the user's days-per-week preference.
 */
export function plannedSessionsPerWeek(
  data: Pick<UserData, "preferences">,
  next: NextSession | null,
): number {
  if (next) return Math.max(1, next.program.days.length);
  return data.preferences?.daysPerWeek ?? 3;
}
