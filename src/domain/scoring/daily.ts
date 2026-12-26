/**
 * The daily check-in categories: sleep, mind (meditation and journaling), steps and alcohol.
 * Each is one number a day, stored as a body metric (`sleep` hours, `sleep_quality` 1–4 (optional,
 * beside the hours), `meditation` minutes, `journal` 1, `steps` count, `alcohol` drinks). Scores look at the last 7 days, ending today
 * when today is logged and yesterday otherwise (so a score does not drop every morning), and are
 * null when nothing was logged in that window.
 */
import { isLive } from "../records";
import type { BodyMetric, BodyMetricKind, CategoryScore, DayKey, Preferences, Timestamp, UserData } from "../types";
import { addDaysToKey, dayKey } from "../units";
import { loggingScore } from "./nutrition";
import { clampScore, scoreFromTarget, tierLabel, weightedScore } from "./tiers";

export const DEFAULT_STEPS_TARGET = 8000;
export const DEFAULT_ALCOHOL_WEEKLY_LIMIT = 7;
export const DEFAULT_MIND_DAYS = 5;
/** Recommended sleep for adults, hours a night; the low end is the default goal. */
export const SLEEP_RANGE_H: readonly [number, number] = [7, 9];
export const DEFAULT_SLEEP_GOAL_H = SLEEP_RANGE_H[0];

/** The person's sleep goal in hours a night (default 7). */
export function sleepGoalH(prefs: Pick<Preferences, "sleepTargetH"> | null | undefined): number {
  const t = prefs?.sleepTargetH;
  return t != null && t >= 4 && t <= 12 ? Math.round(t * 2) / 2 : DEFAULT_SLEEP_GOAL_H;
}

type DailyData = Pick<UserData, "bodyMetrics" | "preferences">;

/** One value per day for a kind (the latest edit wins), up to and including `through`. */
export function dailyValues(metrics: readonly BodyMetric[], kind: BodyMetricKind, through?: DayKey): Map<DayKey, number> {
  const latest = new Map<DayKey, BodyMetric>();
  for (const m of metrics) {
    if (!isLive(m) || m.kind !== kind || (through != null && m.day > through)) continue;
    const cur = latest.get(m.day);
    if (!cur || m.updatedAt >= cur.updatedAt) latest.set(m.day, m);
  }
  return new Map([...latest].map(([d, m]) => [d, m.value]));
}

/** The 7 day keys scored, newest first: ending today if `loggedToday`, else yesterday. */
function windowDays(asOf: Timestamp, loggedToday: boolean): DayKey[] {
  const today = dayKey(asOf);
  const end = loggedToday ? today : addDaysToKey(today, -1);
  return Array.from({ length: 7 }, (_, i) => addDaysToKey(end, -i));
}

const unscored = (pillar: CategoryScore["pillar"]): CategoryScore => ({ pillar, score: null, label: tierLabel(null, pillar), components: [] });
const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;
const oneDecimal = (n: number) => (Math.round(n * 10) / 10).toString();

/**
 * One night against the goal: 100 from the goal up to 9 hours (or an hour past a higher goal),
 * falling to 0 three hours short of it, and gently (never below 60) for very long nights.
 */
export function sleepNightScore(hours: number, goal: number = DEFAULT_SLEEP_GOAL_H): number {
  const lo = goal;
  const hi = Math.max(SLEEP_RANGE_H[1], goal + 1);
  if (hours >= lo && hours <= hi) return 100;
  if (hours > hi) return Math.max(60, Math.round(100 - (hours - hi) * 20));
  return Math.max(0, Math.round(100 - ((lo - hours) / 3) * 100));
}

/** How a night felt, worst first: stored as 1–4 (`sleep_quality`), scored 0–100. */
export const SLEEP_QUALITY = [
  { value: 1, label: "Poor", score: 25 },
  { value: 2, label: "Fair", score: 60 },
  { value: 3, label: "Good", score: 85 },
  { value: 4, label: "Great", score: 100 },
] as const;

/** "Good" for 3; null for no rating (or one out of range). */
export function sleepQualityLabel(value: number | null | undefined): string | null {
  return SLEEP_QUALITY.find((q) => q.value === value)?.label ?? null;
}

/**
 * Sleep: duration 45% (each logged night against the goal), quality 25% (the nights that were
 * rated), logging 30%. Rating is optional: with no rated night, duration carries its 25% too.
 */
export function sleepScore(data: DailyData, asOf: Timestamp): CategoryScore {
  const byDay = dailyValues(data.bodyMetrics, "sleep", dayKey(asOf));
  const logged = windowDays(asOf, (byDay.get(dayKey(asOf)) ?? 0) > 0).filter((d) => (byDay.get(d) ?? 0) > 0);
  const nights = logged.map((d) => byDay.get(d)!);
  if (nights.length === 0) return unscored("sleep");
  const goal = sleepGoalH(data.preferences);
  const ratings = dailyValues(data.bodyMetrics, "sleep_quality", dayKey(asOf));
  const rated = logged.flatMap((d) => SLEEP_QUALITY.find((q) => q.value === ratings.get(d)) ?? []);
  const good = rated.filter((q) => q.value >= 3).length;
  const components: CategoryScore["components"] = [
    { key: "duration", label: "Duration", score: Math.round(mean(nights.map((h) => sleepNightScore(h, goal)))), weight: rated.length ? 0.45 : 0.7, detail: `${oneDecimal(mean(nights))} h a night on logged nights (goal ${oneDecimal(goal)} h)` },
    ...(rated.length ? [{ key: "quality", label: "Quality", score: Math.round(mean(rated.map((q) => q.score))), weight: 0.25, detail: `${good} of ${rated.length} rated ${rated.length === 1 ? "night" : "nights"} good or great` }] : []),
    { key: "logging", label: "Logging", score: loggingScore(nights.length), weight: 0.3, detail: `${nights.length} of the last 7 nights logged` },
  ];
  const score = weightedScore(components);
  return { pillar: "sleep", score, label: tierLabel(score, "sleep"), components };
}

export function mindDaysTarget(prefs: Pick<Preferences, "mindDaysTarget"> | null | undefined): number {
  const t = prefs?.mindDaysTarget;
  return t != null && t >= 1 && t <= 7 ? Math.round(t) : DEFAULT_MIND_DAYS;
}

/** Mind: days in the last 7 with a meditation or a journal entry, against the weekly target. */
export function mindScore(data: DailyData, asOf: Timestamp): CategoryScore {
  const today = dayKey(asOf);
  const meditation = dailyValues(data.bodyMetrics, "meditation", today);
  const journal = dailyValues(data.bodyMetrics, "journal", today);
  const practiced = (d: DayKey) => (meditation.get(d) ?? 0) > 0 || (journal.get(d) ?? 0) > 0;
  const days = windowDays(asOf, practiced(today));
  const done = days.filter(practiced).length;
  if (done === 0) return unscored("mind");
  const target = mindDaysTarget(data.preferences);
  const minutes = Math.round(days.reduce((a, d) => a + (meditation.get(d) ?? 0), 0));
  const journaled = days.filter((d) => (journal.get(d) ?? 0) > 0).length;
  const parts = [minutes > 0 ? `${minutes} min meditated` : null, journaled > 0 ? `journaled ${journaled} ${journaled === 1 ? "day" : "days"}` : null].filter(Boolean).join(", ");
  const components: CategoryScore["components"] = [
    { key: "practice", label: "Practice days", score: clampScore((done / target) * 100), weight: 1, detail: `${done} of the last 7 days (target ${target}): ${parts}` },
  ];
  const score = weightedScore(components);
  return { pillar: "mind", score, label: tierLabel(score, "mind"), components };
}

export function stepsTarget(prefs: Pick<Preferences, "stepsTarget"> | null | undefined): number {
  const t = prefs?.stepsTarget;
  return t != null && t >= 1000 ? Math.round(t) : DEFAULT_STEPS_TARGET;
}

/** Steps: the average of logged days against the target 70%, logging 30%. */
export function stepsScore(data: DailyData, asOf: Timestamp): CategoryScore {
  const byDay = dailyValues(data.bodyMetrics, "steps", dayKey(asOf));
  const logged = windowDays(asOf, (byDay.get(dayKey(asOf)) ?? 0) > 0)
    .map((d) => byDay.get(d) ?? 0)
    .filter((n) => n > 0);
  if (logged.length === 0) return unscored("steps");
  const target = stepsTarget(data.preferences);
  const avg = Math.round(mean(logged));
  const components: CategoryScore["components"] = [
    { key: "steps", label: "Steps", score: scoreFromTarget(avg, target), weight: 0.7, detail: `${avg.toLocaleString("en-US")} a day on logged days (target ${target.toLocaleString("en-US")})` },
    { key: "logging", label: "Logging", score: loggingScore(logged.length), weight: 0.3, detail: `${logged.length} of the last 7 days logged` },
  ];
  const score = weightedScore(components);
  return { pillar: "steps", score, label: tierLabel(score, "steps"), components };
}

export function alcoholWeeklyLimit(prefs: Pick<Preferences, "alcoholWeeklyLimit"> | null | undefined): number {
  const t = prefs?.alcoholWeeklyLimit;
  return t != null && t >= 0 && t <= 50 ? Math.round(t) : DEFAULT_ALCOHOL_WEEKLY_LIMIT;
}

/**
 * A week's drinks against the limit: 100 for none, 70 at the limit, 0 at twice the limit. With a
 * limit of zero, each drink costs 15 points.
 */
export function drinksScore(weekly: number, limit: number): number {
  if (weekly <= 0) return 100;
  if (limit <= 0) return clampScore(100 - weekly * 15);
  const r = weekly / limit;
  return clampScore(r <= 1 ? 100 - 30 * r : 70 - 70 * (r - 1));
}

/**
 * Alcohol: fewer is better. The logged days' average, as a week's worth, against the limit 70%;
 * logging 30% (a dry day is logged as 0).
 */
export function alcoholScore(data: DailyData, asOf: Timestamp): CategoryScore {
  const byDay = dailyValues(data.bodyMetrics, "alcohol", dayKey(asOf));
  const logged = windowDays(asOf, byDay.has(dayKey(asOf)))
    .filter((d) => byDay.has(d))
    .map((d) => byDay.get(d)!);
  if (logged.length === 0) return unscored("alcohol");
  const limit = alcoholWeeklyLimit(data.preferences);
  const weekly = mean(logged) * 7;
  const components: CategoryScore["components"] = [
    { key: "drinks", label: "Drinks", score: drinksScore(weekly, limit), weight: 0.7, detail: `About ${oneDecimal(weekly)} a week at this rate (limit ${limit})` },
    { key: "logging", label: "Logging", score: loggingScore(logged.length), weight: 0.3, detail: `${logged.length} of the last 7 days logged` },
  ];
  const score = weightedScore(components);
  return { pillar: "alcohol", score, label: tierLabel(score, "alcohol"), components };
}
