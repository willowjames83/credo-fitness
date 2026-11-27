/**
 * This week's strength volume in one line: hard sets logged against the plan, and which muscles
 * the week (logged plus the sessions still to come) leaves under or over their band. The Train
 * hub shows it as a summary row; the full table lives one tap down.
 */
import { bandStatus } from "../engine/plan-analysis";
import type { MuscleGroup, Timestamp, UserData } from "../types";
import { loggedVolume, plannedVsLogged } from "./volume";

export interface WeekVolumeSummary {
  logged: number;
  planned: number;
  remaining: number;
  /** Muscles the projected week leaves under their band (excluded muscles never count). */
  below: MuscleGroup[];
  /** Muscles the projected week takes over their band. */
  above: MuscleGroup[];
}

/** Null without an active program. */
export function weekVolumeSummary(
  data: Pick<UserData, "workouts" | "customExercises" | "profile" | "preferences" | "programs" | "programState">,
  asOf: Timestamp,
): WeekVolumeSummary | null {
  const pvl = plannedVsLogged(data, asOf);
  if (!pvl.programId) return null;
  const week = loggedVolume(data, { asOf, weeks: 1 }).weeks[0]!;
  const below: MuscleGroup[] = [];
  const above: MuscleGroup[] = [];
  for (const m of week.muscles) {
    const s = bandStatus(pvl.projected[m.muscle], m.min, m.max, m.status === "excluded");
    if (s === "below") below.push(m.muscle);
    else if (s === "above") above.push(m.muscle);
  }
  return { logged: pvl.totals.logged, planned: pvl.totals.planned, remaining: pvl.totals.remaining, below, above };
}
