/**
 * The public fitness test (`/fitness-test`): which tests it asks for, one result against the
 * same norms the app scores with, and the share link's fragment. Pure; nothing here is stored.
 */
import { CREDO_TEN, getBenchmark } from "../catalog/benchmarks";
import type { BenchmarkId, MassUnit } from "../types";
import { fromDisplayMass, toDisplayMass } from "../units";
import { benchmarkNormInfo } from "./benchmark-norms";
import { benchmarkPercentile, findNorm, valueAtPercentile, type Demographics } from "./norms";
import {
  AGE_BRACKETS,
  PERCENTILE_POINTS,
  ageBracketIndex,
  findStandard,
  type PercentileRow,
  type StandardLift,
} from "./standards";

/** The four of the Ten that need the least equipment: a floor and a bar to hang from. */
export const FITNESS_TEST_HOME: readonly BenchmarkId[] = ["push_ups", "dead_hang", "plank", "pull_ups"];

/** The rest of the Ten, in the app's order. */
export const FITNESS_TEST_GYM: readonly BenchmarkId[] = CREDO_TEN.map((b) => b.id).filter(
  (id) => !FITNESS_TEST_HOME.includes(id),
);

/** The norm tables start at 18, so the test does too. */
export const FITNESS_TEST_AGE = { min: 18, max: 100 } as const;

/** Plausible bodyweight (as onboarding's `WEIGHT_RANGE_KG`): outside it, the unit is likely wrong. */
export const FITNESS_TEST_WEIGHT_KG = { min: 30, max: 300 } as const;

/** The age group a result is compared within: "40–49", "60+". */
export function ageGroupLabel(age: number): string {
  const i = ageBracketIndex(age);
  const [lo, hi] = AGE_BRACKETS[i]!;
  return i === AGE_BRACKETS.length - 1 ? `${lo}+` : `${lo}–${hi}`;
}

/** Pounds where the region uses them, or when it is unknown (as onboarding's `unitsForLocale`). */
export function massUnitForLocale(locale: string | null | undefined): MassUnit {
  const [language, region] = (locale ?? "").split(/[-_]/);
  if (!region) return language?.toLowerCase().startsWith("en") ? "lb" : "kg";
  return ["US", "LR", "MM"].includes(region.toUpperCase()) ? "lb" : "kg";
}

export interface SharedResult {
  id: BenchmarkId;
  /** Whole percentile, 1–99: nobody is ahead of, or behind, everyone. */
  percentile: number;
}

export interface FitnessTestResult extends SharedResult {
  /** In the benchmark's canonical unit. */
  value: number;
  /** The next band up and the value that reaches it (canonical unit); null above the top band. */
  next: { percentile: (typeof PERCENTILE_POINTS)[number]; value: number } | null;
}

/** The strength standard behind each benchmark that uses one (the tests check it stays true). */
const STANDARD_OF: Partial<Record<BenchmarkId, StandardLift>> = {
  hex_bar_deadlift: "trap_bar_deadlift",
  back_squat: "back_squat",
  bench_press: "bench_press",
  farmer_carry: "farmer_carry",
};

function normRow(id: BenchmarkId, who: Demographics): PercentileRow | null {
  const { table } = benchmarkNormInfo(id);
  if (table !== "standards") return findNorm(table, who.sex, who.age);
  const lift = STANDARD_OF[id];
  return lift ? findStandard(lift, who.sex, who.age) : null;
}

/** The result in whole reps, seconds, watts or display kg / lb that still reaches `value`. */
function wholeTarget(id: BenchmarkId, value: number, unit: MassUnit): number {
  const def = getBenchmark(id);
  if (def.lowerIsBetter) return Math.floor(value + 1e-6);
  if (def.unit === "kg") return fromDisplayMass(Math.ceil(toDisplayMass(value, unit) - 1e-6), unit);
  return Math.ceil(value - 1e-6);
}

const clampPercentile = (p: number) => Math.min(99, Math.max(1, Math.round(p)));

/**
 * One result against people the same sex and age group. Null when it cannot be scored: nothing
 * measured, or a bodyweight-relative test without a bodyweight.
 */
export function fitnessTestResult(
  id: BenchmarkId,
  value: number,
  who: Demographics,
  unit: MassUnit,
): FitnessTestResult | null {
  if (!(value > 0)) return null;
  const raw = benchmarkPercentile(id, value, who);
  const row = normRow(id, who);
  if (raw == null || !row) return null;
  const percentile = clampPercentile(raw);
  // Compared with the number shown, so a result shown as the 75th is never sent to the 75th.
  const point = PERCENTILE_POINTS.find((p) => p > percentile);
  if (!point) return { id, value, percentile, next: null };
  const scale = getBenchmark(id).relativeToBodyweight ? who.bodyMassKg! : 1;
  const target = wholeTarget(id, valueAtPercentile(row, point) * scale, unit);
  return { id, value, percentile, next: { percentile: point, value: target } };
}

/** Strongest first; equal percentiles keep the order they came in. */
export function rankResults<T extends SharedResult>(results: readonly T[]): T[] {
  return [...results].sort((a, b) => b.percentile - a.percentile);
}

// ───────────────────────────── share link ─────────────────────────────

const TEN: ReadonlySet<string> = new Set(CREDO_TEN.map((b) => b.id));

/**
 * The fragment for a share link: test ids and percentiles, nothing else (no age, weight or raw
 * result). `r=push_ups.72-dead_hang.40`.
 */
export function encodeSharedResults(results: readonly SharedResult[]): string {
  return `r=${results.map((r) => `${r.id}.${clampPercentile(r.percentile)}`).join("-")}`;
}

/**
 * Read a share link's fragment (with or without the `#`). Anybody can write one, so only the ten
 * known tests get through, once each, with a whole percentile clamped to 1–99.
 */
export function decodeSharedResults(fragment: string): SharedResult[] {
  const body = /^#?r=([a-z0-9_.-]{1,400})$/.exec(fragment)?.[1];
  if (!body) return [];
  const out = new Map<BenchmarkId, SharedResult>();
  for (const part of body.split("-")) {
    const m = /^([a-z0-9_]+)\.(\d{1,3})$/.exec(part);
    if (!m || !TEN.has(m[1]!)) continue;
    const id = m[1] as BenchmarkId;
    if (!out.has(id)) out.set(id, { id, percentile: clampPercentile(Number(m[2])) });
  }
  return [...out.values()];
}
