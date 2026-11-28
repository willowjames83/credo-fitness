/**
 * Provenance of the reference table each benchmark is scored against, so screens can mark
 * results compared with estimated norms. Lifts and the farmer carry use the strength standards
 * (ported verbatim from the iOS tables); every other benchmark uses a norm table in `norms.ts`.
 */
import type { BenchmarkId } from "../types";
import { NORMS, type NormId } from "./norms";

const NORM_OF: Readonly<Record<BenchmarkId, NormId | null>> = {
  hex_bar_deadlift: null,
  back_squat: null,
  bench_press: null,
  farmer_carry: null,
  push_ups: "push_ups",
  pull_ups: "pull_ups",
  dead_hang: "dead_hang",
  plank: "plank",
  row_1000m: "row_1000m",
  norwegian_4x4: "norwegian_4x4_w_per_kg",
  vo2max: "vo2max",
  single_leg_balance: "single_leg_balance",
  wall_sit: "wall_sit",
};

export interface BenchmarkNormInfo {
  /** "standards" (strength standards tables) or the norm table id. */
  table: "standards" | NormId;
  /** True when the table was authored without an authoritative population source. */
  estimate: boolean;
  source: string;
}

export function benchmarkNormInfo(id: BenchmarkId): BenchmarkNormInfo {
  const norm = NORM_OF[id];
  if (!norm) {
    return {
      table: "standards",
      estimate: false,
      source: "Strength standards: 1RM (or load per hand) relative to bodyweight, by sex and age.",
    };
  }
  const spec = NORMS[norm];
  return { table: norm, estimate: spec.estimate, source: spec.source };
}
