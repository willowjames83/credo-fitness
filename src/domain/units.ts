/**
 * Units and calendar helpers. Everything is stored in SI (kg, m, s, cm) and converted only at
 * the display edge, through this module. Calendar helpers use the runtime's local time zone.
 */
import type { DayKey, DistanceUnit, Equipment, ExerciseDefinition, MassUnit, Timestamp } from "./types";

// ───────────────────────────── conversions ─────────────────────────────

/** Exact by definition (international avoirdupois pound). */
export const KG_PER_LB = 0.45359237;
export const M_PER_MI = 1609.344;
export const M_PER_KM = 1000;
export const CM_PER_IN = 2.54;

export const kgToLb = (kg: number): number => kg / KG_PER_LB;
export const lbToKg = (lb: number): number => lb * KG_PER_LB;
export const mToMi = (m: number): number => m / M_PER_MI;
export const miToM = (mi: number): number => mi * M_PER_MI;
export const mToKm = (m: number): number => m / M_PER_KM;
export const kmToM = (km: number): number => km * M_PER_KM;

/** kg → the user's display unit. */
export function toDisplayMass(kg: number, unit: MassUnit): number {
  return unit === "lb" ? kgToLb(kg) : kg;
}

/** A value typed in the user's display unit → kg for storage. */
export function fromDisplayMass(value: number, unit: MassUnit): number {
  return unit === "lb" ? lbToKg(value) : value;
}

/** m → the user's display unit (mi or km). */
export function toDisplayDistance(m: number, unit: DistanceUnit): number {
  return unit === "mi" ? mToMi(m) : mToKm(m);
}

/** A distance typed in mi or km → m for storage. */
export function fromDisplayDistance(value: number, unit: DistanceUnit): number {
  return unit === "mi" ? miToM(value) : kmToM(value);
}

/** cm → whole feet and inches (inches rounded; 12 in carries into a foot). */
export function cmToFtIn(cm: number): { ft: number; in: number } {
  const totalIn = Math.round(cm / CM_PER_IN);
  return { ft: Math.floor(totalIn / 12), in: totalIn % 12 };
}

export function ftInToCm(ft: number, inches: number): number {
  return (ft * 12 + inches) * CM_PER_IN;
}

// ───────────────────────────── rounding ─────────────────────────────

/** Round to the nearest multiple of `increment` (or floor/ceil). Increment ≤ 0 returns the value. */
export function roundToIncrement(
  value: number,
  increment: number,
  mode: "nearest" | "down" | "up" = "nearest",
): number {
  if (!(increment > 0)) return value;
  const q = value / increment;
  // Nudge by a tiny epsilon so 2.4999999 (float noise) rounds like 2.5.
  const eps = 1e-9;
  const n = mode === "down" ? Math.floor(q + eps) : mode === "up" ? Math.ceil(q - eps) : Math.round(q + eps);
  return n * increment;
}

/** Round to a fixed number of decimals, avoiding float noise like 102.50000000001. */
export function roundTo(value: number, decimals = 0): number {
  const f = 10 ** decimals;
  return Math.round(value * f + Number.EPSILON * f) / f;
}

const BARBELL_EQUIPMENT: Equipment[] = ["barbell", "trap_bar"];

/** True when the exercise is loaded with plates on a bar (rounds to 5 lb / 2.5 kg). */
export function isBarbellLoaded(exercise: Pick<ExerciseDefinition, "equipment">): boolean {
  return exercise.equipment.some((e) => BARBELL_EQUIPMENT.includes(e));
}

/** Standard bar weight in kg for the unit system (45 lb or 20 kg). */
export function defaultBarKg(unit: MassUnit): number {
  return unit === "lb" ? lbToKg(45) : 20;
}

/**
 * The smallest jump available in the user's unit for an exercise. Barbells: 5 lb / 2.5 kg (two
 * of the smallest common plates). Other loads: the exercise increment, expressed in the user's
 * unit as the nearest common step (dumbbells go in 5 lb steps in lb gyms).
 */
export function displayIncrement(
  exercise: Pick<ExerciseDefinition, "equipment" | "incrementKg">,
  unit: MassUnit,
): number {
  if (isBarbellLoaded(exercise)) return unit === "lb" ? 5 : 2.5;
  const kg = exercise.incrementKg > 0 ? exercise.incrementKg : 2.5;
  if (unit === "kg") return kg;
  if (kg <= 0.6) return 1;
  if (kg <= 1.25) return 2.5;
  if (kg <= 2.5) return 5;
  if (kg <= 5) return 10;
  return Math.max(5, roundToIncrement(kgToLb(kg), 5));
}

/**
 * Plate-aware rounding of a load in kg. The rounding happens in the user's display unit so a
 * lb user sees a real plate total (e.g. 225 lb, never 224.9), then converts back to kg.
 */
export function roundLoadKg(
  kg: number,
  exercise: Pick<ExerciseDefinition, "equipment" | "incrementKg">,
  unit: MassUnit,
  mode: "nearest" | "down" | "up" = "nearest",
): number {
  if (kg <= 0) return 0;
  const inc = displayIncrement(exercise, unit);
  const display = roundToIncrement(toDisplayMass(kg, unit), inc, mode);
  return fromDisplayMass(display, unit);
}

// ───────────────────────────── formatting ─────────────────────────────

/** Display number of a mass: one decimal at most, trailing ".0" dropped. 102.058 kg → "225" in lb. */
export function displayMassValue(kg: number, unit: MassUnit): number {
  return roundTo(toDisplayMass(kg, unit), 1);
}

/** "225 lb", "102.5 kg". */
export function formatMass(kg: number, unit: MassUnit, opts: { withUnit?: boolean } = {}): string {
  const v = displayMassValue(kg, unit);
  const s = Number.isInteger(v) ? String(v) : v.toFixed(1);
  return opts.withUnit === false ? s : `${s} ${unit}`;
}

/** "5.0 km", "3.11 mi". Below 1 unit shows two decimals. */
export function formatDistance(m: number, unit: DistanceUnit): string {
  const v = toDisplayDistance(m, unit);
  return `${v < 10 ? v.toFixed(2) : v.toFixed(1)} ${unit}`;
}

/** Seconds → "m:ss" or "h:mm:ss". Negative values are clamped to 0. */
export function formatDuration(totalS: number): string {
  const s = Math.max(0, Math.round(totalS));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Pace in seconds per display distance unit, or null if distance is 0. */
export function paceSecondsPer(durationS: number, distanceM: number, unit: DistanceUnit): number | null {
  if (!(distanceM > 0) || !(durationS > 0)) return null;
  return durationS / toDisplayDistance(distanceM, unit);
}

/** "5:30 /km". Null when there is no distance. */
export function formatPace(durationS: number, distanceM: number, unit: DistanceUnit): string | null {
  const p = paceSecondsPer(durationS, distanceM, unit);
  return p === null ? null : `${formatDuration(p)} /${unit}`;
}

/** Rowing split: seconds per 500 m, "1:52 /500m". */
export function formatSplit500(durationS: number, distanceM: number): string | null {
  if (!(distanceM > 0) || !(durationS > 0)) return null;
  return `${formatDuration((durationS / distanceM) * 500)} /500m`;
}

// ───────────────────────────── plates ─────────────────────────────

export const PLATES: Record<MassUnit, number[]> = {
  lb: [45, 35, 25, 10, 5, 2.5],
  kg: [25, 20, 15, 10, 5, 2.5, 1.25],
};

export interface PlateBreakdown {
  unit: MassUnit;
  /** Bar weight in the display unit. */
  bar: number;
  /** Plates for ONE side, heaviest first, in the display unit. */
  perSide: Array<{ plate: number; count: number }>;
  /** Total actually loadable, in the display unit. */
  total: number;
  /** Requested minus loadable, in the display unit (≥ 0). */
  remainder: number;
}

/**
 * Plate calculator. `totalKg` is the bar + plates target. Greedy fill per side with the unit's
 * standard plates. Targets below the bar return an empty bar.
 */
export function platesFor(totalKg: number, unit: MassUnit, barKg: number = defaultBarKg(unit)): PlateBreakdown {
  const bar = roundTo(toDisplayMass(barKg, unit), 2);
  const target = roundTo(toDisplayMass(totalKg, unit), 2);
  let perSideLeft = Math.max(0, (target - bar) / 2);
  const perSide: PlateBreakdown["perSide"] = [];
  for (const plate of PLATES[unit]) {
    const count = Math.floor(perSideLeft / plate + 1e-9);
    if (count > 0) {
      perSide.push({ plate, count });
      perSideLeft = roundTo(perSideLeft - count * plate, 4);
    }
  }
  const loaded = perSide.reduce((s, p) => s + p.plate * p.count, 0);
  const total = roundTo(bar + loaded * 2, 2);
  return { unit, bar, perSide, total, remainder: roundTo(Math.max(0, target - total), 2) };
}

// ───────────────────────────── time & calendar (local) ─────────────────────────────

export const MS_PER_MIN = 60_000;
export const MS_PER_HOUR = 3_600_000;
export const MS_PER_DAY = 86_400_000;

/** Whole years: calendar year of `asOf` minus birth year (birthdays are not collected). */
export function ageFrom(birthYear: number, asOf: Timestamp): number {
  return new Date(asOf).getFullYear() - birthYear;
}

/** Local calendar day `YYYY-MM-DD`. */
export function dayKey(ts: Timestamp): DayKey {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Local midnight at the start of a `DayKey`. */
export function parseDayKey(key: DayKey): Timestamp {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).getTime();
}

export function startOfDay(ts: Timestamp): Timestamp {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Calendar-correct day arithmetic (DST safe): same local time-of-day `n` days later. */
export function addDays(ts: Timestamp, n: number): Timestamp {
  const d = new Date(ts);
  d.setDate(d.getDate() + n);
  return d.getTime();
}

export function addDaysToKey(key: DayKey, n: number): DayKey {
  return dayKey(addDays(parseDayKey(key), n));
}

/** Local midnight on the first day of the calendar month containing `ts`. */
export function startOfMonth(ts: Timestamp): Timestamp {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

/** Local midnight on the first of the month `n` calendar months after the month of `ts`. */
export function addMonths(ts: Timestamp, n: number): Timestamp {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime();
}

/** Local midnight of the Monday that starts the ISO week containing `ts`. */
export function startOfIsoWeek(ts: Timestamp): Timestamp {
  const d = new Date(startOfDay(ts));
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - dow);
  return d.getTime();
}

/** Last millisecond of the ISO week containing `ts` (Sunday 23:59:59.999 local). */
export function endOfIsoWeek(ts: Timestamp): Timestamp {
  return addDays(startOfIsoWeek(ts), 7) - 1;
}

/** ISO-8601 week number and week-year. */
export function isoWeek(ts: Timestamp): { year: number; week: number } {
  const d = new Date(startOfDay(ts));
  const dow = (d.getDay() + 6) % 7;
  // Thursday of this week decides the year.
  d.setDate(d.getDate() - dow + 3);
  const year = d.getFullYear();
  const jan4 = new Date(year, 0, 4);
  const jan4Dow = (jan4.getDay() + 6) % 7;
  const week1Thursday = new Date(year, 0, 4 - jan4Dow + 3);
  const week = 1 + Math.round((d.getTime() - week1Thursday.getTime()) / (7 * MS_PER_DAY));
  return { year, week };
}

/** `2026-W48`. */
export function isoWeekKey(ts: Timestamp): string {
  const { year, week } = isoWeek(ts);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** Whole ISO weeks between the weeks containing `a` and `b` (b − a). */
export function weeksBetween(a: Timestamp, b: Timestamp): number {
  return Math.round((startOfIsoWeek(b) - startOfIsoWeek(a)) / (7 * MS_PER_DAY));
}
