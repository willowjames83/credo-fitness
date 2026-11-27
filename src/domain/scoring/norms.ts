/**
 * Age/sex norm tables and percentile functions for every benchmark.
 *
 * Every table has the same shape as the strength standards: one row of six values
 * (p10, p25, p50, p75, p90, p95) per age bracket (18–29, 30–39, 40–49, 50–59, 60+).
 * For lower-is-better tests (1000 m row) the row is in descending order of value.
 *
 * Provenance is stated per table. Tables marked `// ESTIMATE` have no single authoritative
 * population source; they were authored to be monotone (worse with age, ordered across
 * percentiles) and plausible for a general adult population, and should be revisited when
 * better data is available.
 */
import { getBenchmark } from "../catalog/benchmarks";
import type { BenchmarkId, Sex } from "../types";
import {
  PERCENTILE_POINTS,
  ageBracketIndex,
  findStandard,
  standardPercentile,
  type PercentileRow,
  type StandardLift,
} from "./standards";

type Table = readonly [PercentileRow, PercentileRow, PercentileRow, PercentileRow, PercentileRow];
export type NormTable = Readonly<Record<Sex, Table>>;

export type NormId =
  | "push_ups"
  | "pull_ups"
  | "dead_hang"
  | "plank"
  | "row_1000m"
  | "norwegian_4x4_w_per_kg"
  | "vo2max"
  | "single_leg_balance"
  | "wall_sit"
  | "hanging_knee_raise";

export interface NormSpec {
  table: NormTable;
  lowerIsBetter: boolean;
  /** True when this table was authored without an authoritative source. */
  estimate: boolean;
  source: string;
}

export const NORMS: Readonly<Record<NormId, NormSpec>> = {
  // Men: derived from the ACSM / Canadian Physical Activity, Fitness & Lifestyle Approach
  // push-up categories (needs improvement / fair / good / very good / excellent ≈ quintiles),
  // converted to percentile points. Women: ESTIMATE — ACSM women's norms use knee push-ups;
  // Credo tests standard push-ups for everyone, so the female rows are scaled estimates.
  push_ups: {
    estimate: true,
    lowerIsBetter: false,
    source: "Men: ACSM/CPAFLA categories converted to percentiles. Women: estimate for standard push-ups.",
    table: {
      male: [
        [13, 18, 25, 33, 40, 45],
        [9, 13, 19, 27, 33, 38],
        [7, 11, 15, 22, 28, 32],
        [5, 8, 11, 18, 24, 28],
        [3, 6, 9, 15, 20, 24],
      ],
      // ESTIMATE
      female: [
        [3, 6, 11, 17, 23, 27],
        [2, 5, 9, 15, 20, 24],
        [1, 3, 7, 12, 17, 21],
        [0.5, 2, 5, 9, 14, 17],
        [0.25, 1, 3, 7, 11, 14],
      ],
    },
  },
  // ESTIMATE — strict pull-ups, general adult population (most adults, and most women, cannot
  // do one; the lower rows reflect that).
  pull_ups: {
    estimate: true,
    lowerIsBetter: false,
    source: "Estimate for strict overhand pull-ups in the general adult population.",
    table: {
      male: [
        [1, 4, 8, 13, 17, 20],
        [1, 3, 7, 11, 15, 18],
        [0.5, 2, 5, 9, 13, 16],
        [0.25, 1, 3, 7, 10, 13],
        [0.1, 0.5, 2, 5, 8, 10],
      ],
      female: [
        [0.1, 0.25, 1, 3, 6, 9],
        [0.1, 0.25, 1, 2, 5, 8],
        [0.05, 0.1, 0.5, 2, 4, 6],
        [0.05, 0.1, 0.25, 1, 3, 5],
        [0.05, 0.1, 0.25, 1, 2, 4],
      ],
    },
  },
  // ESTIMATE — seconds. Anchored to the commonly cited longevity targets (≈ 2 min for men,
  // ≈ 90 s for women at 40) as roughly the 90th–95th percentile.
  dead_hang: {
    estimate: true,
    lowerIsBetter: false,
    source: "Estimate (seconds), anchored to common longevity targets.",
    table: {
      male: [
        [20, 35, 55, 80, 105, 120],
        [18, 32, 50, 75, 100, 115],
        [15, 28, 45, 68, 90, 105],
        [12, 22, 38, 58, 78, 92],
        [8, 16, 30, 48, 65, 78],
      ],
      female: [
        [12, 22, 38, 58, 78, 90],
        [10, 20, 35, 52, 72, 85],
        [8, 17, 30, 46, 64, 76],
        [6, 14, 25, 40, 55, 66],
        [4, 10, 20, 32, 45, 55],
      ],
    },
  },
  // ESTIMATE — forearm plank, seconds.
  plank: {
    estimate: true,
    lowerIsBetter: false,
    source: "Estimate (seconds) for a strict forearm plank.",
    table: {
      male: [
        [30, 55, 90, 130, 180, 220],
        [28, 50, 82, 120, 165, 200],
        [25, 45, 75, 110, 150, 185],
        [20, 38, 62, 95, 130, 160],
        [15, 30, 50, 78, 108, 135],
      ],
      female: [
        [27, 50, 80, 118, 162, 198],
        [25, 45, 74, 108, 150, 180],
        [22, 40, 68, 99, 135, 166],
        [18, 34, 56, 86, 117, 144],
        [13, 27, 45, 70, 97, 122],
      ],
    },
  },
  // ESTIMATE — 1000 m erg time in seconds (lower is better), general population rather than
  // the trained population in the Concept2 rankings.
  row_1000m: {
    estimate: true,
    lowerIsBetter: true,
    source: "Estimate (seconds) for a general adult population on a rowing ergometer.",
    table: {
      male: [
        [300, 265, 235, 215, 200, 192],
        [310, 272, 240, 220, 205, 197],
        [320, 282, 248, 227, 211, 203],
        [335, 295, 260, 238, 221, 212],
        [360, 315, 278, 255, 236, 226],
      ],
      female: [
        [345, 305, 270, 247, 230, 221],
        [355, 313, 276, 253, 236, 227],
        [368, 324, 285, 261, 243, 234],
        [385, 340, 299, 274, 254, 244],
        [414, 362, 320, 293, 271, 260],
      ],
    },
  },
  // ESTIMATE — average power across 4 × 4 min intervals, in W/kg. Set at ≈ 75–80% of
  // typical maximal aerobic power for the age group.
  norwegian_4x4_w_per_kg: {
    estimate: true,
    lowerIsBetter: false,
    source: "Estimate (W/kg) at ~75–80% of typical maximal aerobic power.",
    table: {
      male: [
        [1.4, 1.8, 2.3, 2.8, 3.3, 3.6],
        [1.3, 1.7, 2.2, 2.7, 3.2, 3.5],
        [1.2, 1.6, 2.0, 2.5, 3.0, 3.3],
        [1.0, 1.4, 1.8, 2.3, 2.7, 3.0],
        [0.8, 1.2, 1.5, 1.9, 2.3, 2.6],
      ],
      female: [
        [1.15, 1.5, 1.9, 2.3, 2.7, 3.0],
        [1.05, 1.4, 1.8, 2.2, 2.6, 2.9],
        [1.0, 1.3, 1.65, 2.05, 2.45, 2.7],
        [0.85, 1.15, 1.5, 1.9, 2.2, 2.45],
        [0.65, 1.0, 1.25, 1.55, 1.9, 2.15],
      ],
    },
  },
  // Approximate transcription of the FRIEND registry treadmill percentiles (Kaminsky et al.,
  // Mayo Clin Proc 2015) as reproduced in ACSM's Guidelines (10th ed.), ml/kg/min. The 60+
  // bracket uses the 60–69 row. Values are rounded and should be verified against the source
  // before being quoted to users as exact.
  vo2max: {
    estimate: false,
    lowerIsBetter: false,
    source: "FRIEND registry / ACSM Guidelines 10th ed. (approximate transcription).",
    table: {
      male: [
        [32.1, 40.1, 48.0, 55.2, 61.8, 66.3],
        [27.4, 35.0, 42.4, 49.2, 56.5, 59.8],
        [24.4, 31.0, 37.8, 45.0, 52.1, 55.6],
        [21.3, 26.9, 32.6, 39.7, 45.6, 50.7],
        [18.6, 23.7, 28.2, 34.5, 40.3, 43.0],
      ],
      female: [
        [25.3, 30.5, 37.6, 44.7, 51.3, 56.0],
        [20.9, 25.3, 30.9, 36.1, 41.4, 45.8],
        [19.5, 22.1, 27.0, 32.4, 38.4, 41.7],
        [17.3, 19.9, 23.4, 27.6, 32.0, 35.9],
        [15.0, 17.2, 20.0, 23.8, 27.0, 29.4],
      ],
    },
  },
  // ESTIMATE — eyes-open single-leg stance in seconds (capped at 60), shaped after the
  // age-decline reported by Springer et al. (J Geriatr Phys Ther 2007); little sex difference.
  single_leg_balance: {
    estimate: true,
    lowerIsBetter: false,
    source: "Estimate (seconds, eyes open, 60 s cap) shaped after Springer et al. 2007.",
    table: {
      male: [
        [10, 20, 32, 44, 54, 58],
        [10, 20, 32, 44, 54, 58],
        [8, 17, 28, 40, 50, 56],
        [6, 13, 23, 34, 45, 52],
        [3, 7, 14, 24, 35, 42],
      ],
      female: [
        [10, 20, 32, 44, 54, 58],
        [10, 20, 32, 44, 54, 58],
        [8, 17, 28, 40, 50, 56],
        [6, 13, 23, 34, 45, 52],
        [3, 7, 14, 24, 35, 42],
      ],
    },
  },
  // ESTIMATE — wall sit at 90°, seconds.
  wall_sit: {
    estimate: true,
    lowerIsBetter: false,
    source: "Estimate (seconds) for a 90-degree wall sit.",
    table: {
      male: [
        [30, 45, 70, 100, 130, 150],
        [27, 42, 65, 92, 120, 140],
        [24, 38, 58, 84, 110, 128],
        [20, 32, 50, 74, 98, 115],
        [15, 25, 40, 60, 82, 96],
      ],
      female: [
        [27, 40, 63, 90, 117, 135],
        [24, 38, 58, 83, 108, 126],
        [22, 34, 52, 76, 99, 115],
        [18, 29, 45, 67, 88, 104],
        [13, 22, 36, 54, 74, 86],
      ],
    },
  },
  // ESTIMATE — strict hanging knee raises in one set (Core subscore fallback when no plank).
  hanging_knee_raise: {
    estimate: true,
    lowerIsBetter: false,
    source: "Estimate (reps in one strict set).",
    table: {
      male: [
        [4, 8, 12, 18, 24, 28],
        [3, 7, 11, 16, 22, 26],
        [2, 6, 10, 15, 20, 24],
        [1, 4, 8, 12, 17, 20],
        [0.5, 3, 6, 10, 14, 17],
      ],
      female: [
        [2, 5, 9, 14, 19, 23],
        [2, 4, 8, 13, 18, 21],
        [1, 3, 7, 11, 16, 19],
        [0.5, 2, 5, 9, 13, 16],
        [0.25, 1, 4, 7, 11, 14],
      ],
    },
  },
};

export function findNorm(id: NormId, sex: Sex, age: number): PercentileRow {
  const row = NORMS[id].table[sex][ageBracketIndex(age)];
  if (!row) throw new Error("unreachable: bracket index out of range");
  return row;
}

/**
 * Percentile (0–100, unrounded) of a raw value against a norm row. Interpolates linearly
 * between (0 → 0th), the six points, and an extrapolated 100th (p95 × 1.15, or p95 ÷ 1.15
 * for lower-is-better). Values beyond those ends clamp to 0 / 100.
 */
export function normPercentile(value: number, row: PercentileRow, lowerIsBetter = false): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (!lowerIsBetter) return standardPercentile(value, row);
  // Lower is better: interpolate on 1/value so the table stays increasing.
  const inverted = row.map((v) => 1 / v) as unknown as PercentileRow;
  return standardPercentile(1 / value, inverted);
}

export interface Demographics {
  sex: Sex;
  age: number;
  /** Required for bodyweight-relative benchmarks (lifts, farmer carry, 4×4). */
  bodyMassKg?: number | null;
}

const LIFT_STANDARD: Partial<Record<BenchmarkId, StandardLift>> = {
  hex_bar_deadlift: "trap_bar_deadlift",
  back_squat: "back_squat",
  bench_press: "bench_press",
  farmer_carry: "farmer_carry",
};

const BENCHMARK_NORM: Partial<Record<BenchmarkId, NormId>> = {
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

/**
 * Percentile (0–100, unrounded) of a benchmark result in its canonical unit. Returns null when
 * a bodyweight-relative benchmark has no bodyweight.
 */
export function benchmarkPercentile(id: BenchmarkId, value: number, who: Demographics): number | null {
  const def = getBenchmark(id);
  const lift = LIFT_STANDARD[id];
  if (lift) {
    if (!who.bodyMassKg || who.bodyMassKg <= 0) return null;
    return standardPercentile(value / who.bodyMassKg, findStandard(lift, who.sex, who.age));
  }
  const norm = BENCHMARK_NORM[id];
  if (!norm) return null;
  let v = value;
  if (def.relativeToBodyweight) {
    if (!who.bodyMassKg || who.bodyMassKg <= 0) return null;
    v = value / who.bodyMassKg;
  }
  return normPercentile(v, findNorm(norm, who.sex, who.age), NORMS[norm].lowerIsBetter);
}

/** The value at a given percentile (inverse lookup), e.g. "the 50th percentile is 25 reps". */
export function valueAtPercentile(row: PercentileRow, percentile: 10 | 25 | 50 | 75 | 90 | 95): number {
  const i = PERCENTILE_POINTS.indexOf(percentile);
  return row[i] ?? 0;
}
