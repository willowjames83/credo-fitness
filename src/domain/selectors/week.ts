/**
 * The strength sessions for the home and Train screens: what is done this week, what is next and
 * what comes after it, this week and next. Derived from the log and the active program; nothing
 * is stored.
 */
import { completedWorkingSets } from "../records";
import type { Id, MuscleGroup, Program, Timestamp, UserData } from "../types";
import { startOfIsoWeek } from "../units";
import { plannedVsLogged, strengthSessionsBetween, throughMinute } from "./volume";

export interface WeekDone {
  status: "done";
  workoutId: Id;
  name: string;
  startedAt: Timestamp;
  /** Seconds from start to finish, or null when the end was not recorded. */
  durationS: number | null;
  exercises: number;
  workingSets: number;
}

export interface WeekPlanned {
  /** "next": the session Start would begin. "later": after it. */
  status: "next" | "later";
  /** True while there are days left for it this week; else it belongs to next week. */
  thisWeek: boolean;
  programId: Id;
  dayId: Id;
  dayIndex: number;
  label: string;
  focus: MuscleGroup[];
  exercises: number;
  sets: number;
}

export interface WeekSessionsPlan {
  /** Finished strength sessions this ISO week, oldest first. */
  done: WeekDone[];
  /**
   * The coming sessions in order, each plan day at most once (the first is "next"): those still to
   * do this week, then next week's. Never more this week than there are days left in it.
   */
  upcoming: WeekPlanned[];
  /** Sessions planned per week (the program's, else the preference). */
  planned: number;
  /** Every planned session of the week is done; everything in `upcoming` is for next week. */
  weekComplete: boolean;
}

type WeekData = Pick<UserData, "workouts" | "customExercises" | "profile" | "preferences" | "programs" | "programState">;

export function weekSessionsPlan(data: WeekData, asOf: Timestamp): WeekSessionsPlan {
  const done: WeekDone[] = strengthSessionsBetween(data.workouts, startOfIsoWeek(asOf), throughMinute(asOf)).map((w) => ({
    status: "done",
    workoutId: w.id,
    name: w.name,
    startedAt: w.startedAt,
    durationS: w.endedAt != null && w.endedAt > w.startedAt ? Math.round((w.endedAt - w.startedAt) / 1000) : null,
    exercises: w.exercises.filter((e) => !e.skipped && completedWorkingSets(e).length > 0).length,
    workingSets: w.exercises.reduce((a, e) => a + (e.skipped ? 0 : completedWorkingSets(e).length), 0),
  }));
  const program: Program | undefined = data.programs.find((p) => p.id === data.programState?.activeProgramId && p.deletedAt == null);
  if (!program || program.days.length === 0) {
    const planned = data.preferences?.daysPerWeek ?? 3;
    return { done, upcoming: [], planned, weekComplete: done.length >= planned };
  }
  const planned = Math.max(1, program.daysPerWeek || program.days.length);
  const len = program.days.length;
  // The remaining days start from the plan's next day, so the cycle carries on where they stop.
  const left = Math.min(plannedVsLogged(data, asOf).remainingDayIds.length, len);
  const weekComplete = done.length >= planned;
  const nextIndex = (((data.programState?.nextDayIndex ?? 0) % len) + len) % len;
  const upcoming = Array.from({ length: Math.min(len, left + planned) }, (_, k): WeekPlanned => {
    const i = (nextIndex + k) % len;
    const d = program.days[i]!;
    return {
      status: k === 0 ? "next" : "later",
      thisWeek: k < left,
      programId: program.id,
      dayId: d.id,
      dayIndex: i,
      label: d.label,
      focus: d.focus,
      exercises: d.exercises.length,
      sets: d.exercises.reduce((a, e) => a + e.sets, 0),
    };
  });
  return { done, upcoming, planned, weekComplete };
}
