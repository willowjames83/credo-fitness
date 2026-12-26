/**
 * The daily check-ins: one number a day each, stored as body metrics. Sleep, steps and alcohol
 * are their own categories; meditation and journaling make up Mind.
 */
import type { BodyMetric, BodyMetricKind, DayKey, ExtraCategory, ScoreCategory } from "@/domain";
import { dailyValues, sleepQualityLabel } from "@/domain";

export type CheckinKind = Extract<BodyMetricKind, "sleep" | "meditation" | "journal" | "steps" | "alcohol">;

export interface CheckinSpec {
  kind: CheckinKind;
  category: ExtraCategory;
  /** Chip label: "Sleep", "Meditate". */
  label: string;
  /** Sheet title and question. */
  title: string;
  question: string;
  /** Quick picks, in display units. */
  presets: readonly number[];
  unit: string;
  min: number;
  max: number;
  /** Decimal places accepted. */
  decimals: 0 | 1;
  /** "7.5 h", "8,200", "Done". */
  format: (value: number) => string;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const CHECKINS: Record<CheckinKind, CheckinSpec> = {
  sleep: {
    kind: "sleep",
    category: "sleep",
    label: "Sleep",
    title: "Sleep",
    question: "How long did you sleep?",
    presets: [5, 6, 6.5, 7, 7.5, 8, 8.5, 9],
    unit: "h",
    min: 0.5,
    max: 16,
    decimals: 1,
    format: (v) => `${Math.round(v * 10) / 10} h`,
  },
  meditation: {
    kind: "meditation",
    category: "mind",
    label: "Meditate",
    title: "Meditation",
    question: "How long did you meditate?",
    presets: [5, 10, 15, 20, 30],
    unit: "min",
    min: 1,
    max: 600,
    decimals: 0,
    format: (v) => `${Math.round(v)} min`,
  },
  journal: {
    kind: "journal",
    category: "mind",
    label: "Journal",
    title: "Journal",
    question: "Did you journal?",
    presets: [],
    unit: "",
    min: 1,
    max: 1,
    decimals: 0,
    format: () => "Done",
  },
  steps: {
    kind: "steps",
    category: "steps",
    label: "Steps",
    title: "Steps",
    question: "How many steps?",
    presets: [4000, 6000, 8000, 10000, 12000],
    unit: "steps",
    min: 1,
    max: 100_000,
    decimals: 0,
    format: (v) => Math.round(v).toLocaleString("en-US"),
  },
  alcohol: {
    kind: "alcohol",
    category: "alcohol",
    label: "Drinks",
    title: "Alcohol",
    question: "How many drinks?",
    presets: [0, 1, 2, 3, 4],
    unit: "drinks",
    min: 0,
    max: 40,
    decimals: 0,
    format: (v) => plural(Math.round(v), "drink", "drinks"),
  },
};

const BY_CATEGORY: Record<ExtraCategory, CheckinKind[]> = {
  sleep: ["sleep"],
  mind: ["meditation", "journal"],
  steps: ["steps"],
  alcohol: ["alcohol"],
};

/** The check-ins of one category. */
export function checkinsOf(category: ExtraCategory): CheckinKind[] {
  return BY_CATEGORY[category];
}

/** The check-ins to offer for the categories that count, in display order. */
export function checkinsFor(enabled: readonly ScoreCategory[]): CheckinKind[] {
  return (["sleep", "mind", "steps", "alcohol"] as const).filter((c) => enabled.includes(c)).flatMap((c) => BY_CATEGORY[c]);
}

/** A day's value for a check-in, or null when it was not logged (0 drinks is a logged day). */
export function checkinValue(metrics: readonly BodyMetric[], kind: CheckinKind, day: DayKey): number | null {
  const v = dailyValues(metrics, kind).get(day);
  if (v == null) return null;
  return kind === "alcohol" || v > 0 ? v : null;
}

/** How a night felt (1–4), or null when it was not rated. */
export function sleepQualityOf(metrics: readonly BodyMetric[], day: DayKey): number | null {
  const v = dailyValues(metrics, "sleep_quality").get(day);
  return sleepQualityLabel(v) ? v! : null;
}

/** A logged check-in as shown and as read out: "7.5 h · Good" and "7.5 h, good". */
export function checkinText(metrics: readonly BodyMetric[], kind: CheckinKind, day: DayKey, value: number): { shown: string; spoken: string } {
  const text = CHECKINS[kind].format(value);
  const quality = kind === "sleep" ? sleepQualityLabel(sleepQualityOf(metrics, day)) : null;
  return quality ? { shown: `${text} · ${quality}`, spoken: `${text}, ${quality.toLowerCase()}` } : { shown: text, spoken: text };
}
