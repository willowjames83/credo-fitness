/**
 * Strength Score (PRD §3.2, PLAN §4): 80% strength level, 20% consistency.
 *
 * Level: eight subscores weighted 15/15/15/15/10/10/10/10, each the best demographic percentile
 * in the last 90 days. Consistency: finished strength sessions in the last four weeks against
 * the person's sessions-a-week goal (`strengthSessionsTarget`), 100 when the goal is met;
 * pro-rated for someone who started less than four weeks ago. With no session logged
 * (benchmark results only) the score is the level alone.
 *
 *   Upper Push  bench press, overhead press                 (standards)
 *   Upper Pull  barbell row, weighted AND bodyweight pull-ups / chin-ups (added-load ratio)
 *   Lower Push  back squat, front squat                     (standards)
 *   Lower Pull  deadlift, RDL, trap bar deadlift            (standards)
 *   Core        plank hold or hanging knee raise reps       (norms)
 *   Grip        dead hang time                              (norms)
 *   Carry       farmer carry load per hand                  (standards)
 *   Endurance   push-up and pull-up reps (mean of the two)  (norms)
 *
 * Logged sets and benchmark results count alike. Relative strength uses the bodyweight
 * recorded with each workout or test. The overall score re-normalises over subscores that
 * have data and is null with fewer than two.
 */
import { BENCHMARK_BY_ID } from "../catalog/benchmarks";
import { getExercise } from "../catalog/exercises";
import { e1rmSources } from "../engine/e1rm";
import { completedWorkingSetsAsOf, isCompletedSession, isLive, setTime, workoutsAsOf } from "../records";
import { currentBodyMassKg } from "../selectors/current";
import type { BenchmarkId, Id, MassUnit, PillarScore, Sex, Timestamp, UserData } from "../types";
import { MS_PER_DAY, ageFrom, formatMass, toDisplayMass } from "../units";
import { strengthSessionsTarget } from "./goals";
import { findNorm, normPercentile, NORMS, type NormId } from "./norms";
import { findStandard, standardPercentile, type StandardLift } from "./standards";
import { clampScore, tierLabel } from "./tiers";

export type StrengthSubscoreKey =
  | "upper_push"
  | "upper_pull"
  | "lower_push"
  | "lower_pull"
  | "core"
  | "grip"
  | "carry"
  | "endurance";

export const STRENGTH_SUBSCORES: ReadonlyArray<{ key: StrengthSubscoreKey; label: string; weight: number }> = [
  { key: "upper_push", label: "Upper Push", weight: 0.15 },
  { key: "upper_pull", label: "Upper Pull", weight: 0.15 },
  { key: "lower_push", label: "Lower Push", weight: 0.15 },
  { key: "lower_pull", label: "Lower Pull", weight: 0.15 },
  { key: "core", label: "Core", weight: 0.1 },
  { key: "grip", label: "Grip", weight: 0.1 },
  { key: "carry", label: "Carry", weight: 0.1 },
  { key: "endurance", label: "Endurance", weight: 0.1 },
];

export const STRENGTH_WINDOW_DAYS = 90;

export interface StrengthSubscore {
  key: StrengthSubscoreKey;
  label: string;
  weight: number;
  /** 0–100 (the percentile, rounded), or null with no result in the window. */
  score: number | null;
  /** Exercise or benchmark the score came from. */
  keyLift: { id: Id; name: string } | null;
  /** Estimated 1RM (kg) for lift subscores; for pull-ups the added-load equivalent. */
  e1rmKg: number | null;
  /** e1RM ÷ bodyweight (lifts), per-hand load ÷ bodyweight (carry). */
  relativeStrength: number | null;
  percentile: number | null;
  /** Raw best value in `unit` (kg, reps or seconds). */
  value: number | null;
  unit: "kg" | "reps" | "seconds" | null;
  at: Timestamp | null;
}

/** Share of the Strength Score that is consistency (the rest is the strength level). */
export const STRENGTH_CONSISTENCY_WEIGHT = 0.2;
const CONSISTENCY_WEEKS = 4;

export interface StrengthConsistency {
  /** 0–100: sessions done against the goal over the window; 100 when the goal is met. */
  score: number;
  sessions: number;
  /** Days counted: 28, or fewer for someone whose first session was within the last four weeks. */
  days: number;
  /** Sessions a week aimed for. */
  target: number;
}

/**
 * Finished strength sessions over the last four weeks against the sessions-a-week goal. Someone
 * who started within those four weeks is measured only on the time they have had (and on at
 * least the one session they did), so a first day is not marked down for an unfinished week.
 * Null when no session has ever been logged.
 */
export function strengthConsistency(
  data: Pick<UserData, "workouts"> & Partial<Pick<UserData, "preferences" | "programs" | "programState">>,
  asOf: Timestamp,
): StrengthConsistency | null {
  const done = workoutsAsOf(data.workouts, asOf).filter((w) => w.kind === "strength" && isCompletedSession(w));
  if (done.length === 0) return null;
  const first = Math.min(...done.map((w) => w.startedAt));
  const window = CONSISTENCY_WEEKS * 7 * MS_PER_DAY;
  const span = Math.min(window, asOf - first);
  const sessions = done.filter((w) => w.startedAt > asOf - window).length;
  const target = strengthSessionsTarget({ preferences: data.preferences ?? null, programs: data.programs ?? [], programState: data.programState ?? null });
  const expected = Math.max(1, (target * span) / (7 * MS_PER_DAY));
  return { score: clampScore((sessions / expected) * 100), sessions, days: Math.max(1, Math.ceil(span / MS_PER_DAY)), target };
}

export interface StrengthBreakdown {
  score: PillarScore;
  subscores: StrengthSubscore[];
  /** Strength level vs the demographic cohort (the eight movements; the standards are cohort percentiles). */
  percentile: number | null;
  /** Sessions against the goal over the last four weeks; null when it is not part of the score. */
  consistency: StrengthConsistency | null;
  /** e.g. "M, 40–44, 84 kg, Intermediate". */
  demographic: string;
}

interface Candidate {
  percentile: number;
  id: Id;
  name: string;
  e1rmKg: number | null;
  relative: number | null;
  value: number;
  unit: "kg" | "reps" | "seconds";
  at: Timestamp;
}

interface Ctx {
  data: Pick<UserData, "workouts" | "benchmarkResults" | "customExercises">;
  sex: Sex;
  age: number;
  bodyMassKg: number;
  asOf: Timestamp;
  since: Timestamp;
}

const nameOf = (id: Id, data: Ctx["data"]) => getExercise(id, data.customExercises)?.name ?? BENCHMARK_BY_ID.get(id as BenchmarkId)?.name ?? id;

function best(cands: Candidate[]): Candidate | null {
  let b: Candidate | null = null;
  for (const c of cands) if (!b || c.percentile > b.percentile || (c.percentile === b.percentile && c.at > b.at)) b = c;
  return b;
}

function liftCandidates(ctx: Ctx, lift: StandardLift, exerciseId: Id = lift): Candidate[] {
  const row = findStandard(lift, ctx.sex, ctx.age);
  return e1rmSources(ctx.data.workouts, exerciseId, { since: ctx.since, asOf: ctx.asOf, benchmarks: ctx.data.benchmarkResults }).map((s) => {
    const bw = s.bodyMassKg > 0 ? s.bodyMassKg : ctx.bodyMassKg;
    const ratio = bw > 0 ? s.e1rmKg / bw : 0;
    return {
      percentile: standardPercentile(ratio, row),
      id: s.source === "benchmark" ? (exerciseId === "trap_bar_deadlift" ? "hex_bar_deadlift" : exerciseId) : exerciseId,
      name: nameOf(exerciseId, ctx.data),
      e1rmKg: s.e1rmKg,
      relative: ratio,
      value: s.e1rmKg,
      unit: "kg",
      at: s.at,
    };
  });
}

/** Every completed working set of the given exercises in the window, with its workout's bodyweight. */
function setsOf(ctx: Ctx, ids: readonly Id[]) {
  const out: Array<{ id: Id; massKg: number; reps: number; durationS: number; distanceM: number | null; bw: number; at: Timestamp }> = [];
  for (const w of workoutsAsOf(ctx.data.workouts, ctx.asOf)) {
    for (const e of w.exercises) {
      if (!ids.includes(e.exerciseId)) continue;
      for (const s of completedWorkingSetsAsOf(e, w, ctx.asOf)) {
        const at = setTime(s, w);
        if (at < ctx.since) continue;
        out.push({
          id: e.exerciseId,
          massKg: s.massKg,
          reps: s.reps ?? 0,
          durationS: s.durationS ?? 0,
          distanceM: s.distanceM ?? null,
          bw: w.bodyMassKg > 0 ? w.bodyMassKg : ctx.bodyMassKg,
          at,
        });
      }
    }
  }
  return out;
}

function benchmarksOf(ctx: Ctx, id: BenchmarkId) {
  return ctx.data.benchmarkResults.filter((b) => isLive(b) && b.benchmarkId === id && b.testedAt <= ctx.asOf && b.testedAt >= ctx.since && b.value > 0);
}

function normCandidates(ctx: Ctx, norm: NormId, values: Array<{ id: Id; value: number; at: Timestamp }>, unit: "reps" | "seconds"): Candidate[] {
  const row = findNorm(norm, ctx.sex, ctx.age);
  return values
    .filter((v) => v.value > 0)
    .map((v) => ({
      percentile: normPercentile(v.value, row, NORMS[norm].lowerIsBetter),
      id: v.id,
      name: nameOf(v.id, ctx.data),
      e1rmKg: null,
      relative: null,
      value: v.value,
      unit,
      at: v.at,
    }));
}

/** Added-load equivalent of a pull-up set: (bw + added) × (1 + reps/30) − bw. */
export function pullupAddedLoadE1rm(bodyMassKg: number, addedKg: number, reps: number): number {
  if (!(reps > 0) || !(bodyMassKg > 0)) return 0;
  return Math.max(0, (bodyMassKg + addedKg) * (1 + reps / 30) - bodyMassKg);
}

const PULLUP_IDS = ["pullup", "weighted_pullup", "chin_up", "neutral_grip_pullup"];

function upperPull(ctx: Ctx): Candidate[] {
  const row = findStandard("weighted_pullup", ctx.sex, ctx.age);
  const fromSets = setsOf(ctx, PULLUP_IDS).map((s) => {
    const e = pullupAddedLoadE1rm(s.bw, s.massKg, s.reps);
    const ratio = e / s.bw;
    return { percentile: standardPercentile(ratio, row), id: s.id, name: nameOf(s.id, ctx.data), e1rmKg: e, relative: ratio, value: s.reps, unit: "reps" as const, at: s.at };
  });
  const fromBench = benchmarksOf(ctx, "pull_ups").map((b) => {
    const bw = b.bodyMassKg > 0 ? b.bodyMassKg : ctx.bodyMassKg;
    const e = pullupAddedLoadE1rm(bw, 0, b.value);
    const ratio = bw > 0 ? e / bw : 0;
    return { percentile: standardPercentile(ratio, row), id: "pull_ups", name: "Pull-Ups", e1rmKg: e, relative: ratio, value: b.value, unit: "reps" as const, at: b.testedAt };
  });
  return [...liftCandidates(ctx, "barbell_row"), ...fromSets, ...fromBench];
}

function coreCands(ctx: Ctx): Candidate[] {
  const plank = [
    ...setsOf(ctx, ["plank"]).map((s) => ({ id: "plank", value: s.durationS, at: s.at })),
    ...benchmarksOf(ctx, "plank").map((b) => ({ id: "plank", value: b.value, at: b.testedAt })),
  ];
  const hkr = setsOf(ctx, ["hanging_knee_raise"]).map((s) => ({ id: "hanging_knee_raise", value: s.reps, at: s.at }));
  return [...normCandidates(ctx, "plank", plank, "seconds"), ...normCandidates(ctx, "hanging_knee_raise", hkr, "reps")];
}

function gripCands(ctx: Ctx): Candidate[] {
  const hang = [
    ...setsOf(ctx, ["dead_hang"]).map((s) => ({ id: "dead_hang", value: s.durationS, at: s.at })),
    ...benchmarksOf(ctx, "dead_hang").map((b) => ({ id: "dead_hang", value: b.value, at: b.testedAt })),
  ];
  return normCandidates(ctx, "dead_hang", hang, "seconds");
}

/** Minimum carry distance for a logged set to count, when a distance is recorded. */
const MIN_CARRY_M = 20;

function carryCands(ctx: Ctx): Candidate[] {
  const row = findStandard("farmer_carry", ctx.sex, ctx.age);
  const mk = (id: Id, kg: number, bw: number, at: Timestamp): Candidate => {
    const ratio = bw > 0 ? kg / bw : 0;
    return { percentile: standardPercentile(ratio, row), id, name: nameOf(id, ctx.data), e1rmKg: null, relative: ratio, value: kg, unit: "kg", at };
  };
  return [
    ...setsOf(ctx, ["farmer_carry", "kb_farmer_carry"])
      .filter((s) => s.massKg > 0 && (s.distanceM == null || s.distanceM >= MIN_CARRY_M))
      .map((s) => mk(s.id, s.massKg, s.bw, s.at)),
    ...benchmarksOf(ctx, "farmer_carry").map((b) => mk("farmer_carry", b.value, b.bodyMassKg > 0 ? b.bodyMassKg : ctx.bodyMassKg, b.testedAt)),
  ];
}

function enduranceCands(ctx: Ctx): Candidate[] {
  const push = normCandidates(
    ctx,
    "push_ups",
    [
      ...setsOf(ctx, ["push_up"]).filter((s) => s.massKg === 0).map((s) => ({ id: "push_up", value: s.reps, at: s.at })),
      ...benchmarksOf(ctx, "push_ups").map((b) => ({ id: "push_ups", value: b.value, at: b.testedAt })),
    ],
    "reps",
  );
  const pull = normCandidates(
    ctx,
    "pull_ups",
    [
      ...setsOf(ctx, ["pullup"]).filter((s) => s.massKg === 0).map((s) => ({ id: "pullup", value: s.reps, at: s.at })),
      ...benchmarksOf(ctx, "pull_ups").map((b) => ({ id: "pull_ups", value: b.value, at: b.testedAt })),
    ],
    "reps",
  );
  const bp = best(push);
  const bl = best(pull);
  if (bp && bl) {
    // Mean of the two tests; the key "lift" is the weaker one (the one to work on).
    const weaker = bp.percentile <= bl.percentile ? bp : bl;
    return [{ ...weaker, percentile: (bp.percentile + bl.percentile) / 2, at: Math.max(bp.at, bl.at) }];
  }
  return bp ? [bp] : bl ? [bl] : [];
}

function fiveYearBracket(age: number): string {
  if (age < 25) return "18–24";
  if (age >= 60) return "60+";
  const lo = Math.floor(age / 5) * 5;
  return `${lo}–${lo + 4}`;
}

export function demographicContext(
  p: { sex: Sex; age: number; bodyMassKg: number; experience?: string | null },
  unit: MassUnit = "kg",
): string {
  const parts = [p.sex === "female" ? "F" : "M", fiveYearBracket(p.age)];
  if (p.bodyMassKg > 0) parts.push(`${Math.round(toDisplayMass(p.bodyMassKg, unit))} ${unit}`);
  if (p.experience) parts.push(p.experience.charAt(0).toUpperCase() + p.experience.slice(1));
  return parts.join(", ");
}

/** Full breakdown for the Strength Score screen. */
export function strengthBreakdown(
  data: Pick<UserData, "workouts" | "benchmarkResults" | "customExercises" | "profile" | "bodyMetrics"> & Partial<Pick<UserData, "preferences" | "programs" | "programState">>,
  asOf: Timestamp,
  opts: { unit?: MassUnit } = {},
): StrengthBreakdown {
  const profile = data.profile;
  const empty = (demo: string): StrengthBreakdown => ({
    score: { pillar: "strength", score: null, label: tierLabel(null, "strength"), components: [] },
    subscores: STRENGTH_SUBSCORES.map((s) => ({ ...s, score: null, keyLift: null, e1rmKg: null, relativeStrength: null, percentile: null, value: null, unit: null, at: null })),
    percentile: null,
    consistency: null,
    demographic: demo,
  });
  if (!profile) return empty("");
  const unit = opts.unit ?? profile.units.mass;
  const bodyMassKg = currentBodyMassKg(data, asOf);
  const age = ageFrom(profile.birthYear, asOf);
  const demographic = demographicContext({ sex: profile.sex, age, bodyMassKg, experience: profile.experience }, unit);
  const ctx: Ctx = { data, sex: profile.sex, age, bodyMassKg, asOf, since: asOf - STRENGTH_WINDOW_DAYS * MS_PER_DAY };

  const byKey: Record<StrengthSubscoreKey, () => Candidate[]> = {
    upper_push: () => [...liftCandidates(ctx, "bench_press"), ...liftCandidates(ctx, "ohp")],
    upper_pull: () => upperPull(ctx),
    lower_push: () => [...liftCandidates(ctx, "back_squat"), ...liftCandidates(ctx, "front_squat")],
    lower_pull: () => [...liftCandidates(ctx, "deadlift"), ...liftCandidates(ctx, "rdl"), ...liftCandidates(ctx, "trap_bar_deadlift")],
    core: () => coreCands(ctx),
    grip: () => gripCands(ctx),
    carry: () => carryCands(ctx),
    endurance: () => enduranceCands(ctx),
  };

  const subscores: StrengthSubscore[] = STRENGTH_SUBSCORES.map((meta) => {
    const b = best(byKey[meta.key]());
    if (!b) return { ...meta, score: null, keyLift: null, e1rmKg: null, relativeStrength: null, percentile: null, value: null, unit: null, at: null };
    return {
      ...meta,
      score: clampScore(b.percentile),
      keyLift: { id: b.id, name: b.name },
      e1rmKg: b.e1rmKg,
      relativeStrength: b.relative,
      percentile: b.percentile,
      value: b.value,
      unit: b.unit,
      at: b.at,
    };
  });

  const scored = subscores.filter((s) => s.score != null);
  if (scored.length < 2) {
    const e = empty(demographic);
    e.subscores = subscores;
    e.score.components = scored.map((s) => ({ key: s.key, label: s.label, score: s.score!, weight: s.weight, detail: detailOf(s, unit) }));
    return e;
  }
  const w = scored.reduce((a, s) => a + s.weight, 0);
  const level = clampScore(scored.reduce((a, s) => a + s.score! * s.weight, 0) / w);
  const consistency = strengthConsistency(data, asOf);
  const levelShare = consistency ? 1 - STRENGTH_CONSISTENCY_WEIGHT : 1;
  const overall = consistency ? clampScore(level * levelShare + consistency.score * STRENGTH_CONSISTENCY_WEIGHT) : level;
  const components: PillarScore["components"] = scored.map((s) => ({ key: s.key, label: s.label, score: s.score!, weight: s.weight * levelShare, detail: detailOf(s, unit) }));
  if (consistency) {
    components.push({
      key: "consistency",
      label: "Consistency",
      score: consistency.score,
      weight: STRENGTH_CONSISTENCY_WEIGHT,
      detail: `${consistency.sessions} ${consistency.sessions === 1 ? "session" : "sessions"} ${consistency.days >= 28 ? "in the last 4 weeks" : `in your first ${consistency.days} ${consistency.days === 1 ? "day" : "days"}`} (goal ${consistency.target} a week)`,
    });
  }
  return {
    score: { pillar: "strength", score: overall, label: tierLabel(overall, "strength"), components },
    subscores,
    percentile: level,
    consistency,
    demographic,
  };
}

function detailOf(s: StrengthSubscore, unit: MassUnit): string {
  if (!s.keyLift || s.value == null) return "";
  if (s.unit === "kg" && s.e1rmKg != null) return `${s.keyLift.name}: est. 1RM ${formatMass(s.e1rmKg, unit)} (${s.relativeStrength?.toFixed(2)}× bodyweight)`;
  if (s.unit === "kg") return `${s.keyLift.name}: ${formatMass(s.value, unit)} per hand`;
  return `${s.keyLift.name}: ${Math.round(s.value)} ${s.unit === "reps" ? "reps" : "s"}`;
}

export function strengthScore(data: Parameters<typeof strengthBreakdown>[0], asOf: Timestamp): PillarScore {
  return strengthBreakdown(data, asOf).score;
}
