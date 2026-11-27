/**
 * Nutrition Score — protein only (PLAN §4). Over the last 7 days:
 *   protein adherence 60% — the per-day protein curve from NutritionScoreCalculator.swift
 *     against the user's real target, averaged over the days logged;
 *   logging consistency 40% — days logged out of 7 with the Swift step table.
 * The window ends today when something was logged today, else yesterday (so the score does not
 * drop every morning). Null when nothing was logged in the window or there is no target.
 */
import { currentProteinTargetG, proteinByDay } from "../nutrition/targets";
import type { PillarScore, Timestamp, UserData } from "../types";
import { addDaysToKey, dayKey } from "../units";
import { tierLabel, weightedScore } from "./tiers";

/** NutritionScoreCalculator.swift protein curve: 100 within ±10%, linear below, gentle penalty far above. */
export function proteinDayScore(grams: number, target: number): number {
  if (!(target > 0)) return 0;
  const r = Math.min(Math.max(0, grams) / target, 1.3);
  if (r >= 0.9 && r <= 1.1) return 100;
  if (r > 1.1) return Math.max(100 - (r - 1.1) * 200, 60);
  return (r / 0.9) * 100;
}

/** Swift logging table: days logged of 7 → score. */
export const LOGGING_STEPS = [0, 20, 35, 50, 65, 80, 90, 100] as const;

export function loggingScore(daysLogged: number): number {
  return LOGGING_STEPS[Math.max(0, Math.min(7, Math.round(daysLogged)))]!;
}

export function nutritionScore(
  data: Pick<UserData, "proteinEntries" | "profile" | "preferences" | "bodyMetrics" | "workouts">,
  asOf: Timestamp,
): PillarScore {
  const nul: PillarScore = { pillar: "nutrition", score: null, label: tierLabel(null, "nutrition"), components: [] };
  const target = currentProteinTargetG(data, asOf);
  if (!(target > 0)) return nul;
  const today = dayKey(asOf);
  const byDay = proteinByDay(data.proteinEntries.filter((e) => e.day <= today));
  const end = (byDay.get(today) ?? 0) > 0 ? today : addDaysToKey(today, -1);
  const days = Array.from({ length: 7 }, (_, i) => addDaysToKey(end, -i));
  const logged = days.map((d) => byDay.get(d) ?? 0).filter((g) => g > 0);
  if (logged.length === 0) return nul;
  const adherence = logged.reduce((a, g) => a + proteinDayScore(g, target), 0) / logged.length;
  const avg = logged.reduce((a, g) => a + g, 0) / logged.length;
  const components: PillarScore["components"] = [
    { key: "protein", label: "Protein", score: Math.round(adherence), weight: 0.6, detail: `${Math.round(avg)} g a day on logged days (target ${target} g)` },
    { key: "logging", label: "Logging", score: loggingScore(logged.length), weight: 0.4, detail: `${logged.length} of the last 7 days logged` },
  ];
  const score = weightedScore(components);
  return { pillar: "nutrition", score, label: tierLabel(score, "nutrition"), components };
}
