/**
 * Finding the weight (PROGRAMMING.md §3.6a). The first load of a lift Credo does not know is a
 * careful guess from bodyweight, and for a strong lifter it can be half of what they need.
 * "Too easy" cannot say how far off it is, so while a lift is being found the logger asks how many
 * more reps the set had left, corrects the sets still to come, and asks again until it fits.
 *
 * The answer is stored as the set's own RIR; whether a lift is still being found is derived from
 * the log, never stored. The next session starts from the last answer (`recommendSets`).
 */
import { formatMass, roundLoadKg } from "../units";
import type { CustomLookup } from "../catalog/exercises";
import type { ExerciseDefinition, ExerciseRole, MassUnit, Workout, WorkoutExercise, WorkoutSet } from "../types";
import type { LayoffState } from "./block";
import { exerciseHistory } from "./e1rm";
import { isLoggedAfter } from "./past";
import { BACKOFF_FACTOR, correctedLoadKg, minimumLoad, stillFinding } from "./progression";

/** The answers to "how many more could you have done?", and the RIR each is stored as. */
export const RESERVE_ANSWERS = [
  { label: "0", rir: 0 },
  { label: "1–3", rir: 2 },
  { label: "4–6", rir: 5 },
  { label: "7–9", rir: 8 },
  { label: "10+", rir: 10 },
] as const;

/** A set within this many reps of its target effort is at the right weight. */
const ON_TARGET_REPS = 1;

/** Lifts whose working load the question applies to: loaded reps, not primers, power, carries or metcons (nobody counts spare reps mid-round). */
function hasWorkingLoad(def: Pick<ExerciseDefinition, "tracking">, role: ExerciseRole | null | undefined): boolean {
  return def.tracking === "weight_reps" && role !== "primer" && role !== "power" && role !== "carry" && role !== "metcon";
}

export interface FindingContext {
  /** Every workout of the lifter's (the one in progress may be among them). */
  workouts: readonly Workout[];
  /** The workout the exercise is in. */
  workout: Pick<Workout, "id" | "startedAt" | "createdAt" | "isDeload">;
  def: ExerciseDefinition | undefined;
  layoff?: LayoffState | null;
  custom?: CustomLookup;
}

/**
 * Whether Credo is still finding this lift's weight: it has never had an effort answer for it, or
 * the last one said the load was too easy. Never in a deload or the first week back from a layoff
 * (light on purpose), nor for a session typed in afterwards (its loads are already history).
 */
export function isFindingWeight(exercise: Pick<WorkoutExercise, "exerciseId" | "role">, ctx: FindingContext): boolean {
  const { workout, def, layoff } = ctx;
  if (!def || !hasWorkingLoad(def, exercise.role) || workout.isDeload || isLoggedAfter(workout)) return false;
  if (layoff?.firstWeek && layoff.tier !== "none") return false;
  const history = exerciseHistory(
    ctx.workouts.filter((w) => w.id !== workout.id && !w.isDeload),
    exercise.exerciseId,
    { asOf: workout.startedAt, custom: ctx.custom },
  );
  return stillFinding(history);
}

const sameLoad = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/**
 * Whether a just-completed set needs the answer to how many reps it had left (for a lift being found): once per
 * load, so it stops by itself when the weight stays put. After a top set the back-offs follow
 * from it and are not asked about.
 */
export function asksForReserve(exercise: Pick<WorkoutExercise, "sets" | "rir" | "progression">, setId: string): boolean {
  if (exercise.rir != null) return false;
  const working = exercise.sets.filter((s) => s.kind === "working");
  const set = working.find((s) => s.id === setId);
  if (!set || !set.completedAt || !(set.massKg > 0)) return false;
  // "3+" from per-set effort is no answer: it does not say how far off the load is.
  const answered = working.filter((s) => s !== set && !!s.completedAt && s.rir != null && s.rir !== 3);
  if (exercise.progression === "top_set") return !answered.includes(working[0]!);
  return !answered.some((s) => sameLoad(s.massKg, set.massKg));
}

/**
 * The answer a completed set already gives, so nobody is asked: a set that could not be done at
 * all had nothing left, and per-set effort of 0–2 says it exactly. Null when it has to be asked.
 */
export function reserveKnown(set: Pick<WorkoutSet, "reps" | "rir">): number | null {
  if (set.reps === 0) return 0;
  return set.rir != null && set.rir < 3 ? set.rir : null;
}

export interface ReserveOutcome {
  exercise: WorkoutExercise;
  /**
   * up / down: the sets to come changed load; settled: the weight is right; held: it is not, but
   * the next plate is further away than the correction; last: no sets left, so it sets next time.
   */
  result: "up" | "down" | "settled" | "held" | "last";
  /** Load of the next set (or of the set just done, when none is left). */
  massKg: number;
}

/** Apply an answer: record it on the set as its RIR and correct the working sets still to come. */
export function answerReserve(
  exercise: WorkoutExercise,
  setId: string,
  rir: number,
  opts: { def: ExerciseDefinition; unit?: MassUnit },
): ReserveOutcome {
  const { def, unit = "kg" } = opts;
  const idx = exercise.sets.findIndex((s) => s.id === setId);
  const set = exercise.sets[idx];
  if (!set) return { exercise, result: "held", massKg: 0 };
  const answered = exercise.sets.map((s) => (s.id === setId ? { ...s, rir } : s));
  const isNext = (s: WorkoutSet, i: number) => i > idx && s.kind === "working" && !s.completedAt;
  const next = exercise.sets.find(isNext);
  const keep = (result: ReserveOutcome["result"], massKg: number): ReserveOutcome => ({ exercise: { ...exercise, sets: answered }, result, massKg });
  if (!next) return keep("last", set.massKg);

  const reps = set.reps ?? 0;
  const targetOf = (s: WorkoutSet) => ({ reps: s.targetReps ?? exercise.target.repMin, rir: s.targetRir ?? 2 });
  const own = targetOf(set);
  if (Math.abs(reps + rir - (own.reps + own.rir)) <= ON_TARGET_REPS) return keep("settled", next.massKg);

  // Back-offs follow a corrected top set at their usual 90%; straight sets aim at their own target.
  const isTop = exercise.progression === "top_set" && exercise.sets.findIndex((s) => s.kind === "working") === idx;
  const did = { massKg: set.massKg, reps };
  const rawFor = (s: WorkoutSet) => (isTop ? BACKOFF_FACTOR * correctedLoadKg(did, rir, own) : correctedLoadKg(did, rir, targetOf(s)));
  const floor = (kg: number) => Math.max(minimumLoad(def, unit), roundLoadKg(kg, def, unit, "down"));
  const kg = floor(rawFor(next));
  // Compared with the set just done: the sets to come may already carry a smaller live adjustment.
  const from = isTop ? floor(BACKOFF_FACTOR * set.massKg) : set.massKg;
  const heavier = rawFor(next) > (isTop ? BACKOFF_FACTOR : 1) * set.massKg;
  if (sameLoad(kg, from) || kg > from !== heavier) return keep("held", next.massKg);
  const sets = answered.map((s, i) => (isNext(s, i) ? { ...s, massKg: floor(rawFor(s)) } : s));
  return { exercise: { ...exercise, sets }, result: heavier ? "up" : "down", massKg: kg };
}

/** The one-line reaction to an answer, shown above the next set. Null when there is no next set. */
export function reserveMessage(o: Pick<ReserveOutcome, "result" | "massKg">, opts: { unit: MassUnit; perHand?: boolean }): string | null {
  const load = `${formatMass(o.massKg, opts.unit)}${opts.perHand ? " / hand" : ""}`;
  switch (o.result) {
    case "up":
      return `Too light — next set ${load}`;
    case "down":
      return `A bit heavy — next set ${load}`;
    case "settled":
      return `Right weight — stay at ${load}`;
    case "held":
      return `Stay at ${load} for now`;
    case "last":
      return null;
  }
}
