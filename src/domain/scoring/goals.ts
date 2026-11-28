/**
 * What success looks like, per category: one goal each, set by the person (with a sensible
 * default), and where they stand against it now.
 *
 *   Strength   sessions a week        (default: the active plan's days a week)
 *   Cardio     Zone 2 minutes a week  (default 150)
 *   Stability  mobility, stretching or balance sessions a week (default 3)
 *   Nutrition  grams of protein a day (default: from bodyweight and goal)
 *   Sleep      hours a night          (default 7)
 *   Mind       days a week with a meditation or a journal entry (default 5)
 *   Steps      steps a day            (default 8,000)
 *   Alcohol    drinks a week, a limit (default 7)
 *
 * Weekly goals run over the ISO week (Monday to Sunday); daily ones are today's.
 */
import { maxHeartRate, weeklyZone2Minutes } from "../cardio/zones";
import { currentProteinTargetG, dayProtein } from "../nutrition/targets";
import { isLive } from "../records";
import { strengthSessionsBetween, throughMinute } from "../selectors/volume";
import type { DayKey, Preferences, ScoreCategory, Timestamp, UserData } from "../types";
import { addDaysToKey, ageFrom, dayKey, startOfIsoWeek } from "../units";
import { alcoholWeeklyLimit, dailyValues, mindDaysTarget, sleepGoalH, stepsTarget } from "./daily";
import { SCORE_CATEGORIES } from "./personal";
import { stabilitySessionsTarget } from "./stability";

export interface CategoryGoal {
  category: ScoreCategory;
  /** The number aimed for (or, for a limit, stayed under). */
  target: number;
  /** The goal in words: "3 sessions a week", "7 h a night", "At most 7 drinks a week". */
  label: string;
  period: "week" | "day";
  /** Where the person stands this week or today; null when a daily number is not logged yet. */
  value: number | null;
  /** Standing in words: "2 of 3 this week", "Not logged today". */
  progress: string;
  /** 0–1 toward the goal (for a limit: how much of it is used). */
  fraction: number;
  met: boolean;
  /** A ceiling, not a target: success is staying at or under it. */
  limit: boolean;
}

type GoalData = Pick<UserData, "profile" | "preferences" | "programs" | "programState" | "workouts" | "cardioSessions" | "mobilitySessions" | "proteinEntries" | "bodyMetrics">;

/** Strength sessions a week this person aims for: their own number, else the active plan's days. */
export function strengthSessionsTarget(data: Pick<UserData, "preferences" | "programs" | "programState">): number {
  const own = data.preferences?.strengthDaysTarget;
  if (own != null && own >= 1 && own <= 7) return Math.round(own);
  const program = data.programs.find((p) => p.id === data.programState?.activeProgramId && isLive(p));
  return Math.max(1, program ? program.daysPerWeek || program.days.length : (data.preferences?.daysPerWeek ?? 3));
}

/** Zone 2 minutes a week (the cardio target preference; 150 when unset). */
export function zone2Target(prefs: Pick<Preferences, "zone2TargetMinPerWeek"> | null | undefined): number {
  return prefs?.zone2TargetMinPerWeek || 150;
}

const num = (n: number) => n.toLocaleString("en-US");
const trim = (n: number) => String(Math.round(n * 10) / 10);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);

export function categoryGoal(data: GoalData, asOf: Timestamp, category: ScoreCategory): CategoryGoal {
  const today = dayKey(asOf);
  const weekStart = startOfIsoWeek(asOf);
  const weekDays: DayKey[] = Array.from({ length: 7 }, (_, i) => addDaysToKey(dayKey(weekStart), i)).filter((d) => d <= today);
  const toward = (value: number, target: number) => ({ value, fraction: clamp01(target > 0 ? value / target : 0), met: value >= target, limit: false });

  switch (category) {
    case "strength": {
      const target = strengthSessionsTarget(data);
      const done = strengthSessionsBetween(data.workouts, weekStart, throughMinute(asOf)).length;
      return { category, target, period: "week", label: `${target} ${plural(target, "session")} a week`, progress: `${done} of ${target} this week`, ...toward(done, target) };
    }
    case "cardio": {
      const target = zone2Target(data.preferences);
      const age = data.profile ? ageFrom(data.profile.birthYear, asOf) : 40;
      const maxHr = maxHeartRate(age, data.preferences?.maxHrOverride);
      const minutes = weeklyZone2Minutes(data.cardioSessions.filter(isLive), { asOf, maxHr, mode: "calendar" });
      return { category, target, period: "week", label: `${num(target)} min of Zone 2 a week`, progress: `${num(minutes)} of ${num(target)} min this week`, ...toward(minutes, target) };
    }
    case "stability": {
      const target = stabilitySessionsTarget(data.preferences);
      const done = data.mobilitySessions.filter((m) => isLive(m) && m.kind !== "warmup" && m.startedAt >= weekStart && m.startedAt <= asOf).length;
      return { category, target, period: "week", label: `${target} mobility ${plural(target, "session")} a week`, progress: `${done} of ${target} this week`, ...toward(done, target) };
    }
    case "nutrition": {
      const target = currentProteinTargetG(data, asOf);
      const grams = Math.round(dayProtein(data.proteinEntries, today));
      return { category, target, period: "day", label: `${num(target)} g of protein a day`, progress: `${num(grams)} of ${num(target)} g today`, ...toward(grams, target) };
    }
    case "sleep": {
      const target = sleepGoalH(data.preferences);
      const hours = dailyValues(data.bodyMetrics, "sleep", today).get(today) ?? 0;
      const logged = hours > 0;
      return { category, target, period: "day", label: `${trim(target)} h a night`, progress: logged ? `${trim(hours)} of ${trim(target)} h last night` : "Last night not logged", ...toward(hours, target), value: logged ? hours : null };
    }
    case "mind": {
      const target = mindDaysTarget(data.preferences);
      const meditation = dailyValues(data.bodyMetrics, "meditation", today);
      const journal = dailyValues(data.bodyMetrics, "journal", today);
      const days = weekDays.filter((d) => (meditation.get(d) ?? 0) > 0 || (journal.get(d) ?? 0) > 0).length;
      return { category, target, period: "week", label: target >= 7 ? "Every day" : `${target} ${plural(target, "day")} a week`, progress: `${days} of ${target} ${plural(target, "day")} this week`, ...toward(days, target) };
    }
    case "steps": {
      const target = stepsTarget(data.preferences);
      const steps = dailyValues(data.bodyMetrics, "steps", today).get(today) ?? 0;
      const logged = steps > 0;
      return { category, target, period: "day", label: `${num(target)} steps a day`, progress: logged ? `${num(Math.round(steps))} of ${num(target)} today` : "Today not logged", ...toward(steps, target), value: logged ? steps : null };
    }
    case "alcohol": {
      const target = alcoholWeeklyLimit(data.preferences);
      const byDay = dailyValues(data.bodyMetrics, "alcohol", today);
      const logged = weekDays.filter((d) => byDay.has(d));
      const drinks = logged.reduce((a, d) => a + (byDay.get(d) ?? 0), 0);
      return {
        category,
        target,
        period: "week",
        label: target === 0 ? "No drinks" : `At most ${target} ${plural(target, "drink")} a week`,
        progress: logged.length === 0 ? "Nothing logged this week" : `${trim(drinks)} of ${target} this week`,
        value: logged.length === 0 ? null : drinks,
        fraction: clamp01(target > 0 ? drinks / target : drinks > 0 ? 1 : 0),
        met: logged.length > 0 && drinks <= target,
        limit: true,
      };
    }
  }
}

export function categoryGoals(data: GoalData, asOf: Timestamp): Record<ScoreCategory, CategoryGoal> {
  const out = {} as Record<ScoreCategory, CategoryGoal>;
  for (const c of SCORE_CATEGORIES) out[c] = categoryGoal(data, asOf, c);
  return out;
}
