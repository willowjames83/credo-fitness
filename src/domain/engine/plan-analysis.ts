/**
 * Questions screens, the coach and the MCP tools ask about a plan: whether a muscle's weekly
 * sets sit in its band, which exercises give a muscle its hard sets, the audit context for the
 * current lifter, what a regenerated plan changed and a bodyweight ladder move. (The next
 * prescription for one exercise is `nextPrescriptionFor` in next-time.ts.)
 */
import { getExercise } from "../catalog/exercises";
import type { CustomExercise, MuscleGroup, Program, ProgramDay, UserData } from "../types";
import { ageFrom } from "../units";
import { emphasisForGoal, hardSetCredit, inferRole } from "./roles";
import { muscleCredit, type AuditContext } from "./volume";

/** Where a muscle's weekly hard sets sit against its band (a quarter-set of tolerance). */
export type BandStatus = "below" | "in" | "above" | "excluded";

export function bandStatus(sets: number, min: number, max: number, excluded = false): BandStatus {
  if (excluded || max <= 0) return "excluded";
  if (sets < min - 0.25) return "below";
  if (sets > max + 0.25) return "above";
  return "in";
}

export interface Contributor {
  exerciseId: string;
  name: string;
  dayLabel: string;
  sets: number;
  /** Hard-set credit per set (`muscleCredit`): 1 main muscle, 0.5 helper; half that in a metcon. */
  credit: number;
  hardSets: number;
  metcon?: boolean;
}

/** Which exercises of a plan's week give a muscle its hard sets (primer, power and runs excluded). */
export function contributors(
  program: Pick<Program, "days">,
  muscle: MuscleGroup,
  custom?: readonly CustomExercise[],
): Contributor[] {
  const out: Contributor[] = [];
  for (const day of program.days) {
    day.exercises.forEach((pe, i) => {
      const def = getExercise(pe.exerciseId, custom);
      if (!def) return;
      const role = pe.role ?? inferRole(day.exercises, i, custom);
      const credit = muscleCredit(def, muscle) * hardSetCredit(def, role);
      if (credit > 0)
        out.push({
          exerciseId: def.id,
          name: def.name,
          dayLabel: day.label,
          sets: pe.sets,
          credit,
          hardSets: credit * pe.sets,
          ...(role === "metcon" ? { metcon: true } : {}),
        });
    });
  }
  return out.sort((a, b) => b.hardSets - a.hardSets);
}

/** Audit context for the current lifter (their goal and level, even when viewing a library plan). */
export function auditContextFor(
  data: Pick<UserData, "profile" | "preferences" | "customExercises">,
  now: number,
  equipment?: AuditContext["equipment"],
): AuditContext {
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

/** One line on what a regenerated plan changed: exercises in and out, and the weekly sets. */
export function planChanges(
  before: Pick<Program, "days">,
  after: Pick<Program, "days">,
  custom?: readonly CustomExercise[],
): string {
  const ids = (p: Pick<Program, "days">) =>
    p.days.flatMap((d) => d.exercises.map((e) => e.exerciseId));
  const a = new Set(ids(before));
  const b = new Set(ids(after));
  const added = [...b].filter((x) => !a.has(x));
  const removed = [...a].filter((x) => !b.has(x));
  const sets = (p: Pick<Program, "days">) =>
    p.days.reduce((n, d) => n + d.exercises.reduce((m, e) => m + e.sets, 0), 0);
  const name = (id: string) => getExercise(id, custom)?.name ?? id;
  const parts: string[] = [];
  if (added.length)
    parts.push(
      `In: ${added.slice(0, 3).map(name).join(", ")}${added.length > 3 ? ` +${added.length - 3}` : ""}`,
    );
  if (removed.length)
    parts.push(
      `Out: ${removed.slice(0, 3).map(name).join(", ")}${removed.length > 3 ? ` +${removed.length - 3}` : ""}`,
    );
  const sa = sets(before);
  const sb = sets(after);
  parts.push(sa === sb ? `${sb} sets a week, unchanged` : `${sa} → ${sb} sets a week`);
  if (before.days.length !== after.days.length)
    parts.unshift(`${before.days.length} → ${after.days.length} days`);
  return added.length === 0 &&
    removed.length === 0 &&
    sa === sb &&
    before.days.length === after.days.length
    ? "Same exercises and sets — loads and targets refreshed."
    : parts.join(" · ");
}

export interface LadderMove {
  direction: "up" | "down";
  from: string;
  to: string;
}

/**
 * A bodyweight ladder move between the planned exercise and today's: the engine swaps the rung
 * itself, so the program day still names the planned one.
 */
export function ladderMove(
  day: ProgramDay | undefined,
  index: number,
  exerciseId: string,
  custom?: readonly CustomExercise[],
): LadderMove | null {
  const planned = day?.exercises[index];
  if (!planned || planned.exerciseId === exerciseId) return null;
  const def = getExercise(planned.exerciseId, custom);
  const ladder = def?.ladder;
  if (!ladder) return null;
  const a = ladder.indexOf(planned.exerciseId);
  const b = ladder.indexOf(exerciseId);
  if (a < 0 || b < 0) return null;
  return {
    direction: b > a ? "up" : "down",
    from: def!.name,
    to: getExercise(exerciseId, custom)?.name ?? exerciseId,
  };
}
