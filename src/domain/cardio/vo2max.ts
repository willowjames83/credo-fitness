/**
 * VO₂ max: the latest measured value, field estimators, and the age/sex percentile.
 */
import { isLive } from "../records";
import { benchmarkPercentile } from "../scoring/norms";
import { latestBodyMetric } from "../selectors/current";
import type { Sex, Timestamp, UserData } from "../types";
import { MS_PER_DAY, ageFrom } from "../units";
import { maxHeartRate } from "./zones";

/** Uth et al. (2004): VO₂max ≈ 15.3 × HRmax / HRrest. */
export function estimateFromRestingHr(maxHr: number, restingHr: number): number | null {
  if (!(maxHr > 0) || !(restingHr > 0) || restingHr >= maxHr) return null;
  return 15.3 * (maxHr / restingHr);
}

/** Cooper (1968) 12-minute run: (metres − 504.9) ÷ 44.73. */
export function estimateFromCooper(distanceM: number): number | null {
  if (!(distanceM > 504.9)) return null;
  return (distanceM - 504.9) / 44.73;
}

/** Latest VO₂ max benchmark on or before `asOf`. */
export function latestVo2max(results: UserData["benchmarkResults"], asOf: Timestamp): { value: number; testedAt: Timestamp } | null {
  let best: { value: number; testedAt: Timestamp } | null = null;
  for (const r of results) {
    if (!isLive(r) || r.benchmarkId !== "vo2max" || r.testedAt > asOf || !(r.value > 0)) continue;
    if (!best || r.testedAt > best.testedAt) best = { value: r.value, testedAt: r.testedAt };
  }
  return best;
}

export interface Vo2maxReading {
  value: number;
  source: "benchmark" | "resting_hr";
  at: Timestamp;
}

/** Measured results stay current for a year; resting-HR estimates use a reading from the last 30 days. */
const MEASURED_VALID_DAYS = 365;
const RESTING_HR_VALID_DAYS = 30;

/** The best available VO₂ max: a recent measured value, else a resting-heart-rate estimate. */
export function currentVo2max(
  data: Pick<UserData, "benchmarkResults" | "bodyMetrics" | "profile" | "preferences">,
  asOf: Timestamp,
): Vo2maxReading | null {
  const measured = latestVo2max(data.benchmarkResults, asOf);
  if (measured && asOf - measured.testedAt <= MEASURED_VALID_DAYS * MS_PER_DAY) {
    return { value: measured.value, source: "benchmark", at: measured.testedAt };
  }
  if (!data.profile) return null;
  const rhr = latestBodyMetric(data, "resting_hr", asOf);
  if (!rhr) return null;
  const [y, m, d] = rhr.day.split("-").map(Number);
  const at = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).getTime();
  if (asOf - at > RESTING_HR_VALID_DAYS * MS_PER_DAY) return null;
  const maxHr = maxHeartRate(ageFrom(data.profile.birthYear, asOf), data.preferences?.maxHrOverride);
  const v = estimateFromRestingHr(maxHr, rhr.value);
  return v ? { value: v, source: "resting_hr", at } : null;
}

/** Percentile (0–100) of a VO₂ max for age and sex (FRIEND / ACSM table). */
export function vo2maxPercentile(value: number, sex: Sex, age: number): number {
  return benchmarkPercentile("vo2max", value, { sex, age }) ?? 0;
}
