/**
 * Strength standards: 1RM ÷ bodyweight at the 10th–95th percentile by sex and age bracket.
 * Ported verbatim from ios/Credo/Credo/Scoring/StrengthStandards.swift. Ratios are unit-free,
 * so the pound-based iOS app's tables apply unchanged to kg.
 *
 * `weighted_pullup` is ADDED load ÷ bodyweight. `farmer_carry` is load PER HAND ÷ bodyweight.
 */
import type { Sex } from "../types";

export type StandardLift =
  | "bench_press"
  | "ohp"
  | "barbell_row"
  | "weighted_pullup"
  | "back_squat"
  | "front_squat"
  | "deadlift"
  | "rdl"
  | "farmer_carry"
  | "trap_bar_deadlift";

/** p10, p25, p50, p75, p90, p95. */
export type PercentileRow = readonly [number, number, number, number, number, number];

export const PERCENTILE_POINTS = [10, 25, 50, 75, 90, 95] as const;

/** Inclusive age brackets shared by every table. */
export const AGE_BRACKETS: ReadonlyArray<readonly [number, number]> = [
  [18, 29],
  [30, 39],
  [40, 49],
  [50, 59],
  [60, 120],
];

type Table = readonly [PercentileRow, PercentileRow, PercentileRow, PercentileRow, PercentileRow];

export const STRENGTH_STANDARDS: Readonly<Record<StandardLift, Readonly<Record<Sex, Table>>>> = {
  bench_press: {
    male: [
      [0.55, 0.75, 1.0, 1.25, 1.5, 1.65], // 18-29
      [0.5, 0.72, 0.95, 1.2, 1.4, 1.55], // 30-39
      [0.5, 0.7, 0.9, 1.1, 1.3, 1.5], // 40-49
      [0.45, 0.6, 0.8, 1.0, 1.2, 1.35], // 50-59
      [0.35, 0.5, 0.65, 0.85, 1.05, 1.2], // 60+
    ],
    female: [
      [0.25, 0.4, 0.55, 0.75, 0.95, 1.1],
      [0.22, 0.38, 0.52, 0.7, 0.88, 1.02],
      [0.2, 0.35, 0.48, 0.65, 0.82, 0.95],
      [0.18, 0.3, 0.42, 0.58, 0.72, 0.85],
      [0.15, 0.25, 0.35, 0.48, 0.62, 0.72],
    ],
  },
  ohp: {
    male: [
      [0.35, 0.45, 0.6, 0.8, 0.95, 1.05],
      [0.32, 0.42, 0.58, 0.75, 0.9, 1.0],
      [0.3, 0.4, 0.55, 0.7, 0.85, 0.95],
      [0.25, 0.35, 0.48, 0.62, 0.75, 0.85],
      [0.2, 0.28, 0.4, 0.52, 0.65, 0.75],
    ],
    female: [
      [0.18, 0.28, 0.4, 0.55, 0.68, 0.78],
      [0.16, 0.25, 0.38, 0.52, 0.65, 0.72],
      [0.15, 0.22, 0.35, 0.48, 0.6, 0.68],
      [0.12, 0.2, 0.3, 0.42, 0.52, 0.6],
      [0.1, 0.15, 0.25, 0.35, 0.45, 0.52],
    ],
  },
  barbell_row: {
    male: [
      [0.45, 0.6, 0.8, 1.0, 1.2, 1.35],
      [0.42, 0.58, 0.75, 0.95, 1.15, 1.28],
      [0.4, 0.55, 0.72, 0.9, 1.1, 1.22],
      [0.35, 0.48, 0.65, 0.82, 0.98, 1.1],
      [0.28, 0.4, 0.55, 0.7, 0.85, 0.95],
    ],
    female: [
      [0.28, 0.4, 0.55, 0.72, 0.88, 1.0],
      [0.25, 0.38, 0.52, 0.68, 0.82, 0.95],
      [0.22, 0.35, 0.48, 0.62, 0.78, 0.88],
      [0.2, 0.3, 0.42, 0.55, 0.68, 0.78],
      [0.15, 0.25, 0.35, 0.48, 0.58, 0.68],
    ],
  },
  weighted_pullup: {
    male: [
      [0.0, 0.1, 0.25, 0.45, 0.65, 0.8],
      [0.0, 0.08, 0.22, 0.4, 0.58, 0.72],
      [0.0, 0.05, 0.18, 0.35, 0.5, 0.65],
      [0.0, 0.0, 0.12, 0.28, 0.42, 0.55],
      [0.0, 0.0, 0.08, 0.2, 0.35, 0.45],
    ],
    female: [
      [0.0, 0.0, 0.08, 0.2, 0.35, 0.48],
      [0.0, 0.0, 0.05, 0.18, 0.3, 0.42],
      [0.0, 0.0, 0.03, 0.15, 0.25, 0.35],
      [0.0, 0.0, 0.0, 0.1, 0.2, 0.28],
      [0.0, 0.0, 0.0, 0.05, 0.15, 0.22],
    ],
  },
  back_squat: {
    male: [
      [0.65, 0.9, 1.2, 1.5, 1.8, 2.0],
      [0.6, 0.85, 1.15, 1.4, 1.7, 1.9],
      [0.55, 0.78, 1.05, 1.3, 1.55, 1.75],
      [0.48, 0.68, 0.9, 1.12, 1.35, 1.52],
      [0.38, 0.55, 0.75, 0.95, 1.15, 1.3],
    ],
    female: [
      [0.45, 0.65, 0.9, 1.15, 1.4, 1.58],
      [0.42, 0.6, 0.85, 1.08, 1.32, 1.48],
      [0.38, 0.55, 0.78, 1.0, 1.22, 1.38],
      [0.32, 0.48, 0.68, 0.88, 1.08, 1.22],
      [0.25, 0.38, 0.55, 0.72, 0.9, 1.05],
    ],
  },
  front_squat: {
    male: [
      [0.5, 0.7, 0.95, 1.2, 1.45, 1.6],
      [0.48, 0.68, 0.9, 1.12, 1.38, 1.52],
      [0.45, 0.62, 0.85, 1.05, 1.28, 1.42],
      [0.38, 0.55, 0.72, 0.9, 1.1, 1.25],
      [0.3, 0.45, 0.6, 0.78, 0.95, 1.08],
    ],
    female: [
      [0.35, 0.52, 0.72, 0.95, 1.15, 1.3],
      [0.32, 0.48, 0.68, 0.88, 1.08, 1.22],
      [0.28, 0.45, 0.62, 0.82, 1.0, 1.15],
      [0.25, 0.38, 0.55, 0.72, 0.88, 1.0],
      [0.2, 0.32, 0.45, 0.6, 0.75, 0.88],
    ],
  },
  deadlift: {
    male: [
      [0.75, 1.0, 1.35, 1.7, 2.05, 2.3],
      [0.7, 0.95, 1.28, 1.6, 1.95, 2.18],
      [0.65, 0.88, 1.18, 1.48, 1.8, 2.0],
      [0.55, 0.75, 1.0, 1.3, 1.58, 1.75],
      [0.45, 0.62, 0.85, 1.1, 1.35, 1.5],
    ],
    female: [
      [0.55, 0.78, 1.05, 1.35, 1.65, 1.85],
      [0.5, 0.72, 1.0, 1.28, 1.55, 1.75],
      [0.45, 0.65, 0.9, 1.18, 1.42, 1.62],
      [0.38, 0.55, 0.78, 1.02, 1.25, 1.42],
      [0.3, 0.45, 0.65, 0.85, 1.05, 1.22],
    ],
  },
  rdl: {
    male: [
      [0.55, 0.72, 0.95, 1.2, 1.45, 1.6],
      [0.5, 0.68, 0.9, 1.12, 1.38, 1.52],
      [0.48, 0.62, 0.82, 1.05, 1.28, 1.42],
      [0.4, 0.55, 0.72, 0.92, 1.12, 1.25],
      [0.32, 0.45, 0.6, 0.78, 0.95, 1.08],
    ],
    female: [
      [0.38, 0.55, 0.75, 0.95, 1.18, 1.32],
      [0.35, 0.5, 0.7, 0.9, 1.1, 1.25],
      [0.32, 0.45, 0.65, 0.82, 1.02, 1.15],
      [0.28, 0.4, 0.55, 0.72, 0.88, 1.02],
      [0.22, 0.32, 0.45, 0.6, 0.75, 0.88],
    ],
  },
  farmer_carry: {
    male: [
      [0.3, 0.45, 0.6, 0.8, 1.0, 1.15],
      [0.28, 0.42, 0.58, 0.75, 0.95, 1.08],
      [0.25, 0.38, 0.52, 0.7, 0.88, 1.0],
      [0.22, 0.32, 0.45, 0.6, 0.75, 0.88],
      [0.18, 0.25, 0.38, 0.5, 0.65, 0.75],
    ],
    female: [
      [0.2, 0.32, 0.45, 0.6, 0.78, 0.9],
      [0.18, 0.28, 0.42, 0.55, 0.72, 0.85],
      [0.15, 0.25, 0.38, 0.5, 0.65, 0.78],
      [0.12, 0.22, 0.32, 0.45, 0.58, 0.68],
      [0.1, 0.18, 0.28, 0.38, 0.48, 0.58],
    ],
  },
  trap_bar_deadlift: {
    male: [
      [0.8, 1.05, 1.4, 1.78, 2.15, 2.4],
      [0.75, 1.0, 1.35, 1.68, 2.02, 2.28],
      [0.7, 0.92, 1.25, 1.55, 1.88, 2.1],
      [0.58, 0.8, 1.05, 1.35, 1.65, 1.85],
      [0.48, 0.65, 0.9, 1.15, 1.42, 1.58],
    ],
    female: [
      [0.58, 0.82, 1.1, 1.42, 1.72, 1.95],
      [0.52, 0.75, 1.05, 1.35, 1.62, 1.82],
      [0.48, 0.68, 0.95, 1.25, 1.5, 1.7],
      [0.4, 0.58, 0.82, 1.08, 1.32, 1.5],
      [0.32, 0.48, 0.68, 0.9, 1.1, 1.28],
    ],
  },
};

export const STANDARD_LIFTS = Object.keys(STRENGTH_STANDARDS) as StandardLift[];

export function isStandardLift(id: string): id is StandardLift {
  return id in STRENGTH_STANDARDS;
}

/** Index into `AGE_BRACKETS`. Under-18s use the youngest bracket. */
export function ageBracketIndex(age: number): number {
  const i = AGE_BRACKETS.findIndex(([lo, hi]) => age >= lo && age <= hi);
  if (i >= 0) return i;
  return age < 18 ? 0 : AGE_BRACKETS.length - 1;
}

export function findStandard(lift: StandardLift, sex: Sex, age: number): PercentileRow {
  const row = STRENGTH_STANDARDS[lift][sex][ageBracketIndex(age)];
  if (!row) throw new Error("unreachable: bracket index out of range");
  return row;
}

/**
 * Percentile (0–100, unrounded) of a relative-strength ratio against a standard row, by linear
 * interpolation between (0,0), the six table points and (100, p95 × 1.15) — exactly as in
 * StrengthStandards.percentile in the Swift app (which then rounded to an Int).
 */
export function standardPercentile(ratio: number, row: PercentileRow): number {
  if (!(ratio > 0)) return 0;
  const points: Array<[number, number]> = [
    [0, 0],
    ...row.map((r, i) => [PERCENTILE_POINTS[i] as number, r] as [number, number]),
    [100, row[5] * 1.15],
  ];
  const last = points[points.length - 1]!;
  if (ratio >= last[1]) return 100;
  for (let i = 0; i < points.length - 1; i++) {
    const [pLo, rLo] = points[i]!;
    const [pHi, rHi] = points[i + 1]!;
    if (ratio >= rLo && ratio <= rHi) {
      if (rHi === rLo) continue; // zero-width segment (tables with several 0.00 points)
      return pLo + ((ratio - rLo) / (rHi - rLo)) * (pHi - pLo);
    }
  }
  return 0;
}

/** Convenience: percentile of a 1RM for a lift, sex, age and bodyweight. */
export function liftPercentile(lift: StandardLift, oneRmKg: number, bodyMassKg: number, sex: Sex, age: number): number {
  if (!(bodyMassKg > 0)) return 0;
  return standardPercentile(oneRmKg / bodyMassKg, findStandard(lift, sex, age));
}
