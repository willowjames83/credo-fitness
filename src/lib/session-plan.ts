/**
 * The planned strength sessions and the week's session count, shared by Today, the Train hub and
 * the page of one planned workout, so all of them always show the same thing: each session as it
 * will actually be built (rotation, favourites, avoided exercises, equipment, loads) with one time
 * estimate, and "sessions this week" counted against the active program's days.
 *
 * Pure (no React): the screens memoise the calls.
 */
import {
  buildWorkout,
  estimateSessionMinutes,
  type NextSession,
  type ProgramDay,
  type UserData,
  type WeekPlanned,
  type WeekSessionsPlan,
  type Workout,
} from "@/domain";
import { sessionLead, type MovementPhoto } from "./movement-photos";
import { supersetStructure } from "./programming";

export interface PlannedSession {
  /** The workout Start would create (ids are preview ids). */
  workout: Workout;
  /** The one time estimate shown for it, in minutes. */
  minutes: number;
  /** "3 pairs · 2 straight" when the session is built from supersets, else null. */
  structure: string | null;
}

/** A day of the active plan as Start would build it now, with its time estimate. */
export function plannedDay(
  data: UserData,
  next: NextSession,
  day: ProgramDay,
  now: number,
  newId: () => string = previewIds(),
): PlannedSession {
  const workout = buildWorkout(data, {
    programDay: day,
    program: next.program,
    week: next.week,
    isDeload: next.isDeload,
    now,
    newId,
  });
  return {
    workout,
    minutes: estimateSessionMinutes(workout.exercises, { custom: data.customExercises }),
    structure: supersetStructure(workout.exercises),
  };
}

function previewIds() {
  let n = 0;
  return () => `preview-${++n}`;
}

/** The next session as Start would build it, with its time estimate. */
export function plannedSession(data: UserData, next: NextSession, now: number): PlannedSession {
  return plannedDay(data, next, next.day, now);
}

export interface UpcomingSession extends PlannedSession, Pick<WeekPlanned, "status" | "thisWeek" | "label"> {
  day: ProgramDay;
  dayIndex: number;
  /** The lift that stands for it, with its photo; no two sessions share a photo if they can help it. */
  lead: { exerciseId: string; photo: MovementPhoto } | null;
}

/** Every coming session of `weekSessionsPlan`, built as Start would build it now. The first is the next one. */
export function upcomingSessions(
  data: UserData,
  next: NextSession,
  week: WeekSessionsPlan,
  now: number,
): UpcomingSession[] {
  const taken = new Set<MovementPhoto>();
  return week.upcoming.map(({ status, thisWeek, label, dayIndex }) => {
    const day = next.program.days[dayIndex]!;
    const planned = plannedDay(data, next, day, now);
    const lead = sessionLead(planned.workout.exercises, data.customExercises, taken);
    if (lead) taken.add(lead.photo);
    return { ...planned, status, thisWeek, label, day, dayIndex, lead };
  });
}

/** The page of one planned workout (every exercise with its loads, and Start), with its back button leading to `from`. */
export function plannedWorkoutHref(dayId: string, from: string): string {
  return `/app/train/workout?day=${encodeURIComponent(dayId)}&from=${encodeURIComponent(from)}`;
}

/** An exercise's page, with its back button leading to `from` (a path in the app). */
export function exerciseHref(exerciseId: string, from: string): string {
  return `/app/train/exercises/${encodeURIComponent(exerciseId)}?from=${encodeURIComponent(from)}`;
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
