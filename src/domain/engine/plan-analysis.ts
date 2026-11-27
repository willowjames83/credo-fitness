/**
 * Questions screens, the coach and the MCP tools ask about a plan: whether a muscle's weekly
 * sets sit in its band, which exercises give a muscle its hard sets, the audit context for the
 * current lifter, what a regenerated plan changed, a bodyweight ladder move, and the engine's
 * next prescription for one exercise.
 */
import { getExercise } from "../catalog/exercises";
import { isLive } from "../records";
import { currentBodyMassKg } from "../selectors/current";
import type {
  CustomExercise,
  ExerciseDefinition,
  ExerciseRole,
  MuscleGroup,
  Program,
  ProgramDay,
  ProgramExercise,
  UserData,
} from "../types";
import { ageFrom } from "../units";
import { recommendSets, type SetsRecommendation } from "./progression";
import { emphasisForGoal, inferRole } from "./roles";
import { muscleCredit, type AuditContext } from "./volume";
import { defaultRepRange, repRangeFor } from "./weights";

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
  /** Hard-set credit per set (`muscleCredit`): 1 main muscle, 0.5 helper. */
  credit: number;
  hardSets: number;
}

/** Which exercises of a plan's week give a muscle its hard sets (primer and power excluded). */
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
      if (role === "primer" || role === "power") return;
      const credit = muscleCredit(def, muscle);
      if (credit > 0)
        out.push({
          exerciseId: def.id,
          name: def.name,
          dayLabel: day.label,
          sets: pe.sets,
          credit,
          hardSets: credit * pe.sets,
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

export interface NextTarget {
  rec: SetsRecommendation;
  role: ExerciseRole;
  /** True when the role, range and sets come from the active program. */
  inPlan: boolean;
}

/**
 * The engine's next prescription for one exercise for this lifter: from the active program when
 * it (or a rung of its ladder) is in it, else with the exercise's defaults and an inferred role.
 */
export function nextTargetFor(data: UserData, def: ExerciseDefinition, now: number): NextTarget {
  const program = data.programs.find(
    (p) => p.id === data.programState?.activeProgramId && isLive(p),
  );
  const family = new Set([def.id, ...(def.ladder ?? [])]);
  let found: { pe: ProgramExercise; role: ExerciseRole } | null = null;
  for (const d of program?.days ?? []) {
    const i = d.exercises.findIndex((e) => family.has(e.exerciseId));
    if (i >= 0) {
      found = {
        pe: d.exercises[i]!,
        role: d.exercises[i]!.role ?? inferRole(d.exercises, i, data.customExercises),
      };
      break;
    }
  }
  const role: ExerciseRole =
    found?.role ??
    (def.tracking === "duration"
      ? "core"
      : def.tracking === "carry"
        ? "carry"
        : def.compound
          ? "secondary"
          : "accessory");
  const goal = data.profile?.goal ?? "general_fitness";
  const emphasis = data.preferences?.emphasis ?? emphasisForGoal(goal);
  const gym = data.gymProfiles.find(
    (g) => g.id === data.preferences?.activeGymProfileId && isLive(g),
  );
  const age = data.profile ? ageFrom(data.profile.birthYear, now) : undefined;
  const range = found
    ? { repMin: found.pe.repMin, repMax: found.pe.repMax }
    : repRangeFor(def, {
        repRange: data.preferences?.repRange ?? defaultRepRange(emphasis),
        role,
        age,
      });
  const rec = recommendSets(def, {
    workouts: data.workouts.filter((w) => w.status === "completed"),
    benchmarks: data.benchmarkResults,
    profile: data.profile ?? { sex: "male", experience: "beginner", goal, birthYear: 1985 },
    bodyMassKg: currentBodyMassKg(data, now),
    asOf: now,
    unit: data.profile?.units.mass ?? "kg",
    target: range,
    custom: data.customExercises,
    role,
    progression: found && found.pe.exerciseId === def.id ? (found.pe.progression ?? null) : null,
    emphasis,
    sets: found?.pe.sets ?? def.defaults.sets,
    equipment: gym?.equipment,
    targetRir: found?.pe.targetRir ?? null,
  });
  return { rec, role, inPlan: !!found };
}
