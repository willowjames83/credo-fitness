/**
 * This week's strength sessions for the home screen: what is done, what is next and what is
 * still to come before Sunday. Derived from the log and the active program; nothing is stored.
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
  /** "next": the session Start would begin. "later": after it, still this week. */
  status: "next" | "later";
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
   * The plan days still to do this week, in order (the first is "next"). When the week's sessions
   * are all done it holds only the next session, which belongs to next week (`weekComplete`).
   */
  upcoming: WeekPlanned[];
  /** Sessions planned per week (the program's, else the preference). */
  planned: number;
  /** Every planned session of the week is done; `upcoming[0]`, if any, is for next week. */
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
  const byId = new Map(program.days.map((d, i) => [d.id, { d, i }]));
  const remaining = plannedVsLogged(data, asOf).remainingDayIds;
  const weekComplete = done.length >= planned;
  // With the week done (or no days left in it), the next session is still worth showing.
  const nextIndex = (((data.programState?.nextDayIndex ?? 0) % program.days.length) + program.days.length) % program.days.length;
  const ids = remaining.length > 0 ? remaining : [program.days[nextIndex]!.id];
  const upcoming = ids.map((id, k): WeekPlanned => {
    const { d, i } = byId.get(id)!;
    return {
      status: k === 0 ? "next" : "later",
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
