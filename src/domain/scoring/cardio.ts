/**
 * Cardio Score (PLAN §4): Zone 2+ minutes vs the weekly target 40%, session frequency (vs 3
 * per week) 20%, 4-week consistency 20%, VO₂ max percentile 20% — re-normalised over the first
 * three when VO₂ max is unknown. Targets use `scoreFromTarget` from CardioScoreCalculator.swift.
 * Windows are rolling (the 7 days / 4 weeks ending at `asOf`) so the score does not reset on
 * Mondays. Null when the user has never logged cardio and has no VO₂ max.
 */
import { currentVo2max, vo2maxPercentile } from "../cardio/vo2max";
import { maxHeartRate, sessionsInWindow, weeklyZone2Minutes } from "../cardio/zones";
import { isLive } from "../records";
import type { PillarScore, Timestamp, UserData } from "../types";
import { MS_PER_DAY, ageFrom } from "../units";
import { scoreFromTarget, tierLabel, weightedScore } from "./tiers";

export const DEFAULT_ZONE2_TARGET_MIN = 150;
export const SESSIONS_PER_WEEK_TARGET = 3;

export function cardioScore(
  data: Pick<UserData, "cardioSessions" | "benchmarkResults" | "bodyMetrics" | "profile" | "preferences">,
  asOf: Timestamp,
): PillarScore {
  const age = data.profile ? ageFrom(data.profile.birthYear, asOf) : 40;
  const maxHr = maxHeartRate(age, data.preferences?.maxHrOverride);
  const sessions = data.cardioSessions.filter((s) => isLive(s) && s.startedAt <= asOf);
  const vo2 = currentVo2max(data, asOf);
  if (sessions.length === 0 && !vo2) return { pillar: "cardio", score: null, label: tierLabel(null, "cardio"), components: [] };

  const target = data.preferences?.zone2TargetMinPerWeek && data.preferences.zone2TargetMinPerWeek > 0 ? data.preferences.zone2TargetMinPerWeek : DEFAULT_ZONE2_TARGET_MIN;
  const z2 = weeklyZone2Minutes(sessions, { asOf, maxHr, mode: "rolling" });
  const week = sessionsInWindow(sessions, asOf - 7 * MS_PER_DAY, asOf).length;
  let weeksActive = 0;
  for (let i = 0; i < 4; i++) {
    if (sessionsInWindow(sessions, asOf - (i + 1) * 7 * MS_PER_DAY, asOf - i * 7 * MS_PER_DAY).length > 0) weeksActive++;
  }
  const components: PillarScore["components"] = [
    { key: "zone2", label: "Zone 2+ minutes", score: scoreFromTarget(z2, target), weight: 0.4, detail: `${z2} of ${target} min in the last 7 days` },
    { key: "frequency", label: "Sessions", score: scoreFromTarget(week, SESSIONS_PER_WEEK_TARGET), weight: 0.2, detail: `${week} in the last 7 days (target ${SESSIONS_PER_WEEK_TARGET})` },
    { key: "consistency", label: "Consistency", score: scoreFromTarget(weeksActive, 4), weight: 0.2, detail: `${weeksActive} of the last 4 weeks` },
  ];
  if (vo2 && data.profile) {
    const pct = vo2maxPercentile(vo2.value, data.profile.sex, age);
    components.push({
      key: "vo2max",
      label: "VO₂ max",
      score: Math.round(pct),
      weight: 0.2,
      detail: `${vo2.value.toFixed(1)} ml/kg/min${vo2.source === "resting_hr" ? " (estimated from resting heart rate)" : ""}`,
    });
  }
  const score = weightedScore(components);
  return { pillar: "cardio", score, label: tierLabel(score, "cardio"), components };
}
