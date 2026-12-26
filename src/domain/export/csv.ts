/**
 * CSV exports for spreadsheets: one table per kind of record, in the user's display units, with
 * plain headers. Pure: no I/O; the caller turns the string into a file.
 *
 * - RFC 4180 quoting (fields with commas, quotes or line breaks are quoted; quotes doubled).
 * - Lines end with CRLF, which every spreadsheet reads.
 * - Dates and times are local (`YYYY-MM-DD`, `HH:mm`), like everything else in the app.
 * - Fields that start with `=`, `+`, `-` or `@` in free text (labels, notes) are prefixed with a
 *   single quote so a spreadsheet does not evaluate them as formulas.
 */
import { getExercise } from "../catalog/exercises";
import { isLive } from "../records";
import type {
  BodyMetric,
  BodyMetricKind,
  CardioSession,
  CustomExercise,
  DistanceUnit,
  MassUnit,
  ProteinEntry,
  Workout,
} from "../types";
import { dayKey, roundTo, toDisplayDistance, toDisplayMass } from "../units";

export type CsvCell = string | number | boolean | null | undefined;

const CM_PER_IN = 2.54;

/** One CSV field. Numbers are written without float noise; null/undefined are empty. */
export function csvField(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(roundTo(value, 3)) : "";
  if (typeof value === "boolean") return value ? "yes" : "no";
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Free text from the user: neutralise formula injection before quoting. */
export function csvText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/** Header plus rows → a CSV document (CRLF line endings, trailing newline). */
export function toCsv(header: readonly string[], rows: readonly (readonly CsvCell[])[]): string {
  return [header, ...rows].map((r) => r.map(csvField).join(",")).join("\r\n") + "\r\n";
}

/** Local `HH:mm`. */
export function localTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function mass(kg: number, unit: MassUnit): number {
  return roundTo(toDisplayMass(kg, unit), 1);
}

export interface CsvUnits {
  mass: MassUnit;
  distance: DistanceUnit;
}

// ───────────────────────────── workouts: one row per set ─────────────────────────────

export function workoutsCsv(
  workouts: readonly Workout[],
  units: CsvUnits,
  custom: readonly CustomExercise[] = [],
): string {
  const header = [
    "Date",
    "Start time",
    "Workout",
    "Exercise",
    "Set",
    "Set type",
    `Weight (${units.mass})`,
    "Reps",
    "Duration (s)",
    "Distance (m)",
    "RIR",
    "Completed",
    "Workout notes",
  ];
  const rows: CsvCell[][] = [];
  const sorted = workouts.filter(isLive).sort((a, b) => a.startedAt - b.startedAt);
  for (const w of sorted) {
    for (const ex of w.exercises) {
      const name = getExercise(ex.exerciseId, custom)?.name ?? ex.exerciseId;
      ex.sets.forEach((s, i) => {
        rows.push([
          dayKey(w.startedAt),
          localTime(w.startedAt),
          csvText(w.name),
          csvText(name),
          i + 1,
          s.kind === "warmup" ? "Warm-up" : "Working",
          mass(s.massKg, units.mass),
          s.reps ?? null,
          s.durationS ?? null,
          s.distanceM ?? null,
          s.rir ?? null,
          s.completedAt != null,
          csvText(w.notes ?? null),
        ]);
      });
    }
  }
  return toCsv(header, rows);
}

// ───────────────────────────── cardio ─────────────────────────────

const CARDIO_TYPE_LABEL: Record<CardioSession["type"], string> = {
  run: "Run",
  walk: "Walk",
  hike: "Hike",
  cycle: "Cycle",
  row: "Row",
  swim: "Swim",
  elliptical: "Elliptical",
  stairs: "Stairs",
  ruck: "Ruck",
  other: "Other",
};

const PROTOCOL_LABEL: Record<CardioSession["protocol"], string> = {
  zone2: "Zone 2",
  norwegian_4x4: "Norwegian 4x4",
  intervals: "HIIT",
  tempo: "Tempo",
  free: "Free",
};

export function cardioCsv(sessions: readonly CardioSession[], units: CsvUnits): string {
  const header = [
    "Date",
    "Start time",
    "Type",
    "Protocol",
    "Duration (min)",
    `Distance (${units.distance})`,
    "Avg heart rate (bpm)",
    "Max heart rate (bpm)",
    "Effort (RPE 1-10)",
    "Avg power (W)",
    "Source",
    "Notes",
  ];
  const rows = sessions
    .filter(isLive)
    .sort((a, b) => a.startedAt - b.startedAt)
    .map((c): CsvCell[] => [
      dayKey(c.startedAt),
      localTime(c.startedAt),
      CARDIO_TYPE_LABEL[c.type] ?? c.type,
      PROTOCOL_LABEL[c.protocol] ?? c.protocol,
      roundTo(c.durationS / 60, 1),
      c.distanceM != null ? roundTo(toDisplayDistance(c.distanceM, units.distance), 2) : null,
      c.avgHr ?? null,
      c.maxHr ?? null,
      c.rpe ?? null,
      c.avgWatts ?? null,
      c.source,
      csvText(c.notes ?? null),
    ]);
  return toCsv(header, rows);
}

// ───────────────────────────── protein ─────────────────────────────

export function proteinCsv(entries: readonly ProteinEntry[]): string {
  const header = ["Date", "Time", "Protein (g)", "Label"];
  const rows = entries
    .filter(isLive)
    .sort((a, b) => (a.day === b.day ? a.loggedAt - b.loggedAt : a.day < b.day ? -1 : 1))
    .map((e): CsvCell[] => [
      e.day,
      localTime(e.loggedAt),
      roundTo(e.grams, 1),
      csvText(e.label ?? null),
    ]);
  return toCsv(header, rows);
}

// ───────────────────────────── body metrics ─────────────────────────────

const METRIC_LABEL: Record<BodyMetricKind, string> = {
  weight: "Weight",
  body_fat: "Body fat",
  waist: "Waist",
  resting_hr: "Resting heart rate",
  hrv: "HRV",
  sleep: "Sleep",
  sleep_quality: "Sleep quality",
  steps: "Steps",
  alcohol: "Alcohol",
  meditation: "Meditation",
  journal: "Journal",
};

/** Display value and unit for a body metric in the user's units. */
export function bodyMetricDisplay(
  kind: BodyMetricKind,
  value: number,
  unit: MassUnit,
): { value: number; unit: string } {
  switch (kind) {
    case "weight":
      return { value: mass(value, unit), unit };
    case "waist":
      return unit === "lb"
        ? { value: roundTo(value / CM_PER_IN, 1), unit: "in" }
        : { value: roundTo(value, 1), unit: "cm" };
    case "body_fat":
      return { value: roundTo(value, 1), unit: "%" };
    case "resting_hr":
      return { value: Math.round(value), unit: "bpm" };
    case "hrv":
      return { value: Math.round(value), unit: "ms" };
    case "sleep":
      return { value: roundTo(value, 2), unit: "h" };
    case "sleep_quality":
      return { value: Math.round(value), unit: "of 4" };
    case "steps":
      return { value: Math.round(value), unit: "steps" };
    case "alcohol":
      return { value: roundTo(value, 1), unit: "drinks" };
    case "meditation":
      return { value: Math.round(value), unit: "min" };
    case "journal":
      return { value: value > 0 ? 1 : 0, unit: "entry" };
  }
}

export function bodyMetricsCsv(metrics: readonly BodyMetric[], units: CsvUnits): string {
  const header = ["Date", "Metric", "Value", "Unit", "Source"];
  const rows = metrics
    .filter(isLive)
    .sort((a, b) => (a.day === b.day ? a.kind.localeCompare(b.kind) : a.day < b.day ? -1 : 1))
    .map((m): CsvCell[] => {
      const d = bodyMetricDisplay(m.kind, m.value, units.mass);
      return [m.day, METRIC_LABEL[m.kind] ?? m.kind, d.value, d.unit, m.source];
    });
  return toCsv(header, rows);
}
