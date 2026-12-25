/**
 * Simulation harness (PROGRAMMING.md §4) — test-only helpers, not exported from `@/domain`.
 *
 * A simulated lifter follows the plan the engine builds, session by session, and reports
 * honestly. The strength-response model is deliberately simple:
 *
 *  - Each exercise has a true capacity: a 1RM in kg for loaded work, a max rep count for
 *    bodyweight reps, a max hold for timed work and a max load per hand for carries. It is set at
 *    first exposure so the engine's (conservative) first prescription leaves ~4 reps in reserve —
 *    which assumes the first guess is about right. `strength` gives a lifter true 1RMs instead,
 *    whatever the engine guesses, and has them answer "how many more?" (§3.6a) while a lift's
 *    weight is being found.
 *  - Within a session the lifter does the target reps when able; each later working set has
 *    half a rep less in the tank (fatigue). Reps possible at a load come from inverse Epley.
 *    Reported RIR = reps possible − reps done (0 = failed short of the target).
 *  - Power work (swings, jumps, throws) is never near its limit: its capacity is set so the first
 *    prescription is about a quarter of what the lifter could move for one rep.
 *  - Adaptation: after each training week, an exercise with at least one hard set (within four
 *    reps of failure, measured honestly — not the logger's capped "3 or more") gains
 *    `gainPerWeek` × min(1, hard sets ÷ 4) of capacity (default 0.8%/week, a realistic rate for
 *    a trained intermediate). The first `EARLY_WEEKS` trained weeks of a lift gain
 *    `EARLY_GAIN`× that: a lifter starting a new plan relearns the movement and gains fast at
 *    first (skill and practice), then settles. A week without training loses 1% (detraining).
 *    An optional ceiling per exercise models a lifter who has stalled.
 *  - Adherence is a fraction of planned sessions done, sampled with a seeded PRNG so runs are
 *    deterministic. Layoffs skip whole weeks.
 */
import { getExercise } from "../catalog/exercises";
import type { Equipment, ExerciseDefinition, Id, Preferences, Profile, Program, Readiness, Timestamp, UserData, Workout, WorkoutExercise } from "../types";
import { addDays } from "../units";
import { RESERVE_ANSWERS, answerReserve, asksForReserve, isFindingWeight } from "./calibration";
import { generateProgram } from "./generator";
import { isPower } from "./roles";
import { advanceProgramState, buildWorkout, nextSession } from "./session";

export interface SimLifter {
  /** Capacity growth per trained week (fraction). */
  gainPerWeek?: number;
  /** Fraction of planned sessions performed (0–1). */
  adherence?: number;
  seed?: number;
  /** Weeks (1-based) with no training at all. */
  layoffWeeks?: readonly number[];
  /** Readiness for a session (default "normal"). */
  readiness?: (week: number, session: number) => Readiness;
  /** True-strength ceilings (kg 1RM) — the lifter stops improving there. */
  ceilings?: Readonly<Record<Id, number>>;
  /**
   * True 1RMs (kg) this lifter starts with, instead of ones derived from the first prescription.
   * These lifts also get the logger's in-session correction, answered honestly.
   */
  strength?: Readonly<Record<Id, number>>;
  /** Fraction of the plan's sets the lifter does in a given week (default 1): models light weeks. */
  volumeFraction?: (week: number) => number;
}

export interface SimSession {
  week: number;
  at: Timestamp;
  workout: Workout;
}

export interface SimResult {
  data: UserData;
  program: Program;
  sessions: SimSession[];
  /** True capacity per exercise at the end. */
  capacity: Map<Id, number>;
}

/** mulberry32 — tiny deterministic PRNG. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The first trained weeks of a lift gain faster (relearning a movement on a new plan)… */
export const EARLY_WEEKS = 4;
/** …by this factor over the base rate. */
export const EARLY_GAIN = 3;

const WEEKDAYS: Record<number, number[]> = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5] };

/** Reps possible at `kg` for a 1RM of `oneRm` (inverse Epley). */
function repsPossible(oneRm: number, kg: number): number {
  if (kg <= 0) return 99;
  return Math.max(0, 30 * (oneRm / kg - 1));
}

export interface SimulationInput {
  profile: Profile;
  preferences: Preferences;
  equipment: readonly Equipment[];
  /** Monday 07:00 local of week 1. */
  start: Timestamp;
  weeks: number;
  lifter?: SimLifter;
  /** Use this program instead of generating one. */
  program?: Program;
  /**
   * Records the lifter starts with (favourites and notes, body weights, benchmarks, gym profiles):
   * the engine reads them as it builds each session. The gym in `preferences.activeGymProfileId`
   * is used when it is among `gymProfiles`.
   */
  base?: Partial<Pick<UserData, "exerciseSettings" | "bodyMetrics" | "benchmarkResults" | "gymProfiles">>;
  /** No sessions after this time (a history that ends today, mid-week). */
  until?: Timestamp;
  /** Prefix for generated ids (default "sim"). */
  idPrefix?: string;
}

export function runSimulation(input: SimulationInput): SimResult {
  const lifter = input.lifter ?? {};
  const rand = prng(lifter.seed ?? 7);
  const gain = lifter.gainPerWeek ?? 0.008;
  const program = input.program ?? generateProgram(input.profile, input.preferences, input.equipment, { now: input.start, id: "sim-plan" });
  const ownGym = input.base?.gymProfiles?.find((g) => g.id === input.preferences.activeGymProfileId);
  const gym = ownGym ?? { id: "gym", createdAt: 0, updatedAt: 0, name: "Gym", location: "commercial_gym" as const, equipment: [...input.equipment] };
  let data: UserData = {
    profile: input.profile,
    preferences: { ...input.preferences, activeGymProfileId: gym.id },
    gymProfiles: ownGym ? input.base!.gymProfiles! : [gym],
    programs: [program],
    programState: { id: "me", createdAt: input.start, updatedAt: input.start, activeProgramId: program.id, startedAt: input.start, week: 1, nextDayIndex: 0 },
    workouts: [],
    customExercises: [],
    exerciseSettings: input.base?.exerciseSettings ?? [],
    cardioSessions: [],
    mobilitySessions: [],
    benchmarkResults: input.base?.benchmarkResults ?? [],
    proteinEntries: [],
    proteinPresets: [],
    bodyMetrics: input.base?.bodyMetrics ?? [],
  };
  const capacity = new Map<Id, number>(Object.entries(lifter.strength ?? {}));
  /** Trained weeks per exercise so far. */
  const exposure = new Map<Id, number>();
  const sessions: SimSession[] = [];
  let n = 0;
  const prefix = input.idPrefix ?? "sim";
  const newId = () => `${prefix}-${++n}`;
  const days = WEEKDAYS[Math.min(6, Math.max(2, program.days.length))] ?? WEEKDAYS[3]!;

  for (let week = 1; week <= input.weeks; week++) {
    const hardSets = new Map<Id, number>();
    const away = (lifter.layoffWeeks ?? []).includes(week);
    days.forEach((dow, si) => {
      if (away) return;
      if (rand() > (lifter.adherence ?? 1)) return;
      const at = addDays(input.start, (week - 1) * 7 + dow) + 10 * 3_600_000;
      if (input.until != null && at > input.until) return;
      const next = nextSession(data, at);
      if (!next) return;
      const readiness = lifter.readiness?.(week, si) ?? "normal";
      const built = buildWorkout(data, { programDay: next.day, program: next.program, week: next.week, now: at, newId, readiness });
      const finding = new Set(
        built.exercises
          .filter((e) => lifter.strength?.[e.exerciseId] != null && isFindingWeight(e, { workouts: data.workouts, workout: built, def: getExercise(e.exerciseId) }))
          .map((e) => e.id),
      );
      const done = perform(built, at, capacity, hardSets, lifter.volumeFraction?.(week) ?? 1, finding);
      if (input.until != null && (done.endedAt ?? at) > input.until) return;
      data = { ...data, workouts: [...data.workouts, done], programState: advanceProgramState(data.programState!, program, at + 3_600_000) };
      sessions.push({ week, at, workout: done });
    });
    // Adaptation (or detraining) at the end of the week.
    for (const [id, cap] of capacity) {
      const sets = hardSets.get(id) ?? 0;
      const trained = (exposure.get(id) ?? 0) + (sets > 0 ? 1 : 0);
      exposure.set(id, trained);
      const rate = gain * (trained <= EARLY_WEEKS ? EARLY_GAIN : 1);
      let next = sets > 0 ? cap * (1 + rate * Math.min(1, sets / 4)) : cap * (away ? 0.99 : 1);
      const ceiling = lifter.ceilings?.[id];
      if (ceiling != null) next = Math.min(next, ceiling);
      capacity.set(id, next);
    }
  }
  return { data, program, sessions, capacity };
}

/** The lifter performs a built workout: target reps when able, honest RIR. */
function perform(w: Workout, at: Timestamp, capacity: Map<Id, number>, hardSets: Map<Id, number>, volumeFraction: number, finding: ReadonlySet<Id>): Workout {
  let t = at;
  const exercises = w.exercises.map((e): WorkoutExercise => {
    const def = getExercise(e.exerciseId);
    if (!def) return e;
    const working = e.sets.filter((s) => s.kind === "working");
    const first = working[0];
    if (!capacity.has(def.id) && first) {
      const r = first.targetReps ?? e.target.repMin;
      if (def.tracking === "weight_reps" && isPower(def)) capacity.set(def.id, Math.max(first.massKg, 1) * 4);
      else if (def.tracking === "weight_reps") capacity.set(def.id, Math.max(first.massKg, 1) * (1 + (r + 4) / 30));
      else if (def.tracking === "bodyweight_reps") capacity.set(def.id, r + 4 + first.massKg / 1.25);
      else if (def.tracking === "duration") capacity.set(def.id, r + 15);
      // Carries: the first load is a conservative guess; most lifters can carry half as much again.
      else capacity.set(def.id, Math.max(first.massKg, 1) * 1.5);
    }
    const cap = capacity.get(def.id) ?? 0;
    if (finding.has(e.id)) {
      t += 120_000 * e.sets.length;
      return findWeight(e, def, cap, t, hardSets);
    }
    const keep = Math.max(1, Math.round(working.length * volumeFraction));
    let wi = 0;
    let lastRir: number | null = null;
    const sets = e.sets
      .filter((s) => s.kind !== "working" || wi++ < keep)
      .map((s, idx) => {
        t += 120_000;
        if (s.kind === "warmup") return { ...s, completedAt: t };
        const target = s.targetReps ?? e.target.repMin;
        const fatigue = 0.5 * Math.max(0, idx - e.sets.findIndex((x) => x.kind === "working"));
        if (def.tracking === "duration") {
          const done = Math.min(target, cap - fatigue * 2);
          return { ...s, durationS: Math.max(1, Math.round(done)), completedAt: t };
        }
        if (def.tracking === "carry") {
          const ok = s.massKg <= cap;
          // A carry near the lifter's limit is hard work and drives adaptation like a hard set.
          if (s.massKg >= cap * 0.85) hardSets.set(def.id, (hardSets.get(def.id) ?? 0) + 1);
          return { ...s, distanceM: ok ? target : Math.round(target * 0.6), completedAt: t };
        }
        let possible: number;
        // Bodyweight: capacity is max reps; each 1.25 kg of added load costs about a rep.
        if (def.tracking === "bodyweight_reps") possible = Math.max(0, cap - s.massKg / 1.25);
        else possible = repsPossible(cap, s.massKg);
        possible = Math.floor(possible - fatigue);
        const done = Math.max(0, Math.min(target, possible));
        // Reported like the logger: 0, 1, 2 or "3 or more".
        const rir = Math.max(0, Math.min(3, possible - done));
        lastRir = rir;
        // A hard set is within four reps of failure (the true margin, not the capped report):
        // easy deload sets do not drive adaptation.
        if (possible - done <= 4) hardSets.set(def.id, (hardSets.get(def.id) ?? 0) + 1);
        return { ...s, reps: done, rir, completedAt: t };
      });
    return { ...e, sets, rir: lastRir == null ? null : Math.min(3, lastRir) };
  });
  return { ...w, exercises, status: "completed", endedAt: t + 60_000, updatedAt: t + 60_000 };
}

/** The lifter does an exercise whose weight is being found, answering "how many more?" honestly. */
function findWeight(e: WorkoutExercise, def: ExerciseDefinition, oneRm: number, t: Timestamp, hardSets: Map<Id, number>): WorkoutExercise {
  let ex = e;
  let nth = 0;
  for (const { id } of e.sets) {
    const s = ex.sets.find((x) => x.id === id)!;
    const target = s.targetReps ?? e.target.repMin;
    const possible = Math.floor(repsPossible(oneRm, s.massKg) - (s.kind === "working" ? 0.5 * nth++ : 0));
    const reps = s.kind === "working" ? Math.max(0, Math.min(target, possible)) : (s.reps ?? 0);
    ex = { ...ex, sets: ex.sets.map((x) => (x.id === id ? { ...x, reps, completedAt: t } : x)) };
    if (s.kind !== "working") continue;
    const left = possible - reps;
    if (left <= 4) hardSets.set(def.id, (hardSets.get(def.id) ?? 0) + 1);
    if (!asksForReserve(ex, id)) continue;
    const answer = reps === 0 ? RESERVE_ANSWERS[0] : RESERVE_ANSWERS[left <= 0 ? 0 : left <= 3 ? 1 : left <= 6 ? 2 : left <= 9 ? 3 : 4]!;
    ex = answerReserve(ex, id, answer.rir, { def }).exercise;
  }
  return ex;
}
