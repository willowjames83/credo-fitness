/** Body metric kinds: labels, display units and conversions, and per-kind series. Pure. */
import {
  CM_PER_IN,
  fromDisplayMass,
  isLive,
  toDisplayMass,
  type BodyMetric,
  type BodyMetricKind,
  type DistanceUnit,
  type MassUnit,
} from "@/domain";

export interface MetricSpec {
  kind: BodyMetricKind;
  label: string;
  /** Display unit for the user's settings. */
  unit: (u: { mass: MassUnit; distance: DistanceUnit }) => string;
  toDisplay: (stored: number, u: { mass: MassUnit; distance: DistanceUnit }) => number;
  fromDisplay: (value: number, u: { mass: MassUnit; distance: DistanceUnit }) => number;
  decimals: number;
  /** Plausible range in display units, for validation. */
  range: (u: { mass: MassUnit; distance: DistanceUnit }) => [number, number];
  /** Which direction is generally good, for colouring changes. */
  goodWhen: "up" | "down" | "neutral";
  hint: string;
}

const id = (v: number) => v;

export const METRICS: Record<BodyMetricKind, MetricSpec> = {
  weight: {
    kind: "weight",
    label: "Weight",
    unit: (u) => u.mass,
    toDisplay: (v, u) => toDisplayMass(v, u.mass),
    fromDisplay: (v, u) => fromDisplayMass(v, u.mass),
    decimals: 1,
    range: (u) => (u.mass === "lb" ? [66, 660] : [30, 300]),
    goodWhen: "neutral",
    hint: "Sets starting loads, relative strength and your protein target.",
  },
  resting_hr: {
    kind: "resting_hr",
    label: "Resting heart rate",
    unit: () => "bpm",
    toDisplay: id,
    fromDisplay: id,
    decimals: 0,
    range: () => [25, 140],
    goodWhen: "down",
    hint: "Measured on waking. Also estimates VO₂ max when you have no test.",
  },
  hrv: {
    kind: "hrv",
    label: "HRV",
    unit: () => "ms",
    toDisplay: id,
    fromDisplay: id,
    decimals: 0,
    range: () => [5, 300],
    goodWhen: "up",
    hint: "Overnight heart-rate variability from your watch or ring.",
  },
  sleep: {
    kind: "sleep",
    label: "Sleep",
    unit: () => "h",
    toDisplay: id,
    fromDisplay: id,
    decimals: 1,
    range: () => [0, 16],
    goodWhen: "up",
    hint: "Hours asleep last night.",
  },
  sleep_quality: {
    kind: "sleep_quality",
    label: "Sleep quality",
    unit: () => "of 4",
    toDisplay: id,
    fromDisplay: id,
    decimals: 0,
    range: () => [1, 4],
    goodWhen: "up",
    hint: "How the night felt, from 1 (poor) to 4 (great).",
  },
  steps: {
    kind: "steps",
    label: "Steps",
    unit: () => "steps",
    toDisplay: id,
    fromDisplay: id,
    decimals: 0,
    range: () => [0, 100000],
    goodWhen: "up",
    hint: "Daily step count.",
  },
  alcohol: {
    kind: "alcohol",
    label: "Alcohol",
    unit: () => "drinks",
    toDisplay: id,
    fromDisplay: id,
    decimals: 1,
    range: () => [0, 40],
    goodWhen: "down",
    hint: "Drinks that day. Log 0 for a dry day.",
  },
  meditation: {
    kind: "meditation",
    label: "Meditation",
    unit: () => "min",
    toDisplay: id,
    fromDisplay: id,
    decimals: 0,
    range: () => [0, 600],
    goodWhen: "up",
    hint: "Minutes meditated that day.",
  },
  journal: {
    kind: "journal",
    label: "Journal",
    unit: () => "",
    toDisplay: id,
    fromDisplay: id,
    decimals: 0,
    range: () => [0, 1],
    goodWhen: "up",
    hint: "Whether you journaled that day.",
  },
  body_fat: {
    kind: "body_fat",
    label: "Body fat",
    unit: () => "%",
    toDisplay: id,
    fromDisplay: id,
    decimals: 1,
    range: () => [2, 70],
    goodWhen: "down",
    hint: "From a scan, calipers or a smart scale. Use one method.",
  },
  waist: {
    kind: "waist",
    label: "Waist",
    unit: (u) => (u.distance === "mi" ? "in" : "cm"),
    toDisplay: (v, u) => (u.distance === "mi" ? v / CM_PER_IN : v),
    fromDisplay: (v, u) => (u.distance === "mi" ? v * CM_PER_IN : v),
    decimals: 1,
    range: (u) => (u.distance === "mi" ? [16, 80] : [40, 200]),
    goodWhen: "down",
    hint: "Measured at the navel, relaxed, after breathing out.",
  },
};

/** The body measurements listed on the Body screen (the daily check-ins have their own homes). */
export const SECONDARY_METRICS: BodyMetricKind[] = [
  "resting_hr",
  "hrv",
  "sleep",
  "steps",
  "body_fat",
  "waist",
];

/** Live entries of one kind, newest day first (latest edit wins within a day). */
export function entriesOf(metrics: readonly BodyMetric[], kind: BodyMetricKind): BodyMetric[] {
  return metrics
    .filter((m) => isLive(m) && m.kind === kind)
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : b.updatedAt - a.updatedAt));
}

/** One value per day (the latest edit), oldest first, for charts. */
export function dailySeries(metrics: readonly BodyMetric[], kind: BodyMetricKind): BodyMetric[] {
  const seen = new Set<string>();
  const out: BodyMetric[] = [];
  for (const m of entriesOf(metrics, kind)) {
    if (seen.has(m.day)) continue;
    seen.add(m.day);
    out.push(m);
  }
  return out.reverse();
}

export function formatMetric(
  spec: MetricSpec,
  stored: number,
  u: { mass: MassUnit; distance: DistanceUnit },
): string {
  const v = spec.toDisplay(stored, u);
  return v.toLocaleString("en-US", {
    maximumFractionDigits: spec.decimals,
    minimumFractionDigits: 0,
  });
}

/** Validate a display value; returns an error message or null. */
export function validateMetric(
  spec: MetricSpec,
  value: number | null,
  u: { mass: MassUnit; distance: DistanceUnit },
): string | null {
  if (value == null || !Number.isFinite(value)) return `Enter your ${spec.label.toLowerCase()}.`;
  const [lo, hi] = spec.range(u);
  if (value < lo || value > hi)
    return `That looks off. Enter a value between ${lo} and ${hi} ${spec.unit(u)}.`;
  return null;
}
