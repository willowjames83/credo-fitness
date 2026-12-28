import { z } from "zod";
import {
  dayKey,
  displayMassValue,
  formatMass,
  fromDisplayDistance,
  fromDisplayMass,
  getExercise,
  parseDayKey,
  roundTo,
  searchExercises,
  toDisplayDistance,
  type CustomLookup,
  type DistanceUnit,
  type ExerciseDefinition,
  type MassUnit,
  type Timestamp,
} from "@/domain";
import { ToolFailure } from "./tools/define";

/**
 * Conversions and shared input schemas for the tools. Storage is SI; tools speak the user's
 * units (profile setting, overridable per call) and convert only here, through the domain's
 * `units` module.
 */

// ───────────────────────────── shared input fields ─────────────────────────────

export const unitInput = z
  .enum(["kg", "lb"])
  .optional()
  .describe("Weight unit for this call's inputs and outputs. Defaults to the user's setting.");

export const distanceUnitInput = z
  .enum(["km", "mi"])
  .optional()
  .describe("Distance unit for this call's inputs and outputs. Defaults to the user's setting.");

export const dayInput = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.")
  .describe("Calendar day, YYYY-MM-DD, in the user's local time.");

/** Whether `tz` is an IANA time zone this runtime knows. */
export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const timezoneInput = z
  .string()
  .min(1)
  .max(64)
  .refine(isTimeZone, "Use an IANA time zone such as America/New_York or Europe/London.")
  .optional()
  .describe(
    "The user's IANA time zone (e.g. America/New_York). Decides what \"today\" is when no day is given. " +
      "Without it, today is the server's calendar day (UTC on most hosts), so pass this or the day itself.",
  );

/** Widest UTC offset in use (UTC+14): a day this far ahead of the server is "today" somewhere. */
const MAX_AHEAD_MS = 14 * 3_600_000;

/** Today (`YYYY-MM-DD`) in `timeZone`, or the server's calendar day without one. */
export function todayIn(now: Timestamp, timeZone?: string): string {
  if (!timeZone) return dayKey(now);
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * The latest day a client may log against: today in its time zone when it said which, else the
 * calendar day at UTC+14 (so a user ahead of the server's clock is never told their today is
 * "in the future").
 */
export function latestDay(now: Timestamp, timeZone?: string): string {
  return timeZone ? todayIn(now, timeZone) : dayKey(now + MAX_AHEAD_MS);
}

export const whenInput = z
  .string()
  .max(40)
  .describe(
    "When it happened: an ISO 8601 date-time with offset (2026-11-27T07:30:00-05:00) or a date (2026-11-27, taken as midday). Defaults to now.",
  );

export const limitInput = (max: number, def: number) =>
  z.number().int().min(1).max(max).optional().describe(`Maximum items to return (1–${max}, default ${def}).`);

export const cursorInput = z
  .string()
  .max(20)
  .optional()
  .describe("Pagination cursor from a previous call's `nextCursor`.");

// ───────────────────────────── values ─────────────────────────────

/** kg → the display unit, ≤ 1 decimal (225 lb stays 225). */
export function mass(kg: number, unit: MassUnit): number {
  return displayMassValue(kg, unit);
}

export function massOrNull(kg: number | null | undefined, unit: MassUnit): number | null {
  return kg == null ? null : mass(kg, unit);
}

/** A display value → kg, validated. */
export function massToKg(value: number, unit: MassUnit): number {
  return roundTo(fromDisplayMass(value, unit), 4);
}

export function fmtMass(kg: number, unit: MassUnit): string {
  return formatMass(kg, unit);
}

export function distance(m: number, unit: DistanceUnit): number {
  return roundTo(toDisplayDistance(m, unit), 2);
}

export function distanceToM(value: number, unit: DistanceUnit): number {
  return roundTo(fromDisplayDistance(value, unit), 1);
}

export function iso(ts: Timestamp | null | undefined): string | null {
  return ts == null ? null : new Date(ts).toISOString();
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parse a `whenInput`. Dates alone are midday local; date-times must parse and may not be in
 * the future (a little clock skew is allowed).
 */
export function parseWhen(input: string | undefined, now: Timestamp, field = "date"): Timestamp {
  if (!input) return now;
  const ts = DATE_ONLY.test(input) ? parseDayKey(input) + 12 * 3_600_000 : Date.parse(input);
  if (!Number.isFinite(ts)) throw new ToolFailure(`${field} "${input}" is not a valid date. Use 2026-11-27 or 2026-11-27T07:30:00-05:00.`);
  if (ts > now + 10 * 60_000) throw new ToolFailure(`${field} is in the future. Credo only logs things that already happened.`);
  if (ts < Date.UTC(1990, 0, 1)) throw new ToolFailure(`${field} is too far in the past.`);
  return DATE_ONLY.test(input) ? Math.min(ts, now) : ts;
}

/** A `[from, to]` window from optional day inputs (inclusive days), defaulting to `defaultDays` back. */
export function dayRange(
  from: string | undefined,
  to: string | undefined,
  now: Timestamp,
  defaultDays: number,
): { from: Timestamp; to: Timestamp; fromDay: string; toDay: string } {
  const toTs = to ? parseDayKey(to) + 86_400_000 - 1 : now;
  const fromTs = from ? parseDayKey(from) : toTs - defaultDays * 86_400_000;
  if (!Number.isFinite(fromTs) || !Number.isFinite(toTs)) throw new ToolFailure("Dates must be YYYY-MM-DD.");
  if (fromTs > toTs) throw new ToolFailure("`from` is after `to`.");
  return { from: fromTs, to: toTs, fromDay: dayKey(fromTs), toDay: dayKey(toTs) };
}

// ───────────────────────────── paging ─────────────────────────────

export function page<T>(items: readonly T[], cursor: string | undefined, limit: number): { items: T[]; nextCursor: string | null; total: number } {
  const offset = cursor ? Number.parseInt(cursor, 10) : 0;
  if (!Number.isInteger(offset) || offset < 0) throw new ToolFailure("That cursor is not valid. Start again without one.");
  const slice = items.slice(offset, offset + limit);
  const next = offset + slice.length;
  return { items: slice, nextCursor: next < items.length ? String(next) : null, total: items.length };
}

// ───────────────────────────── exercises ─────────────────────────────

/** Up to `n` catalogue suggestions for an unknown exercise id or name. */
export function exerciseSuggestions(idOrName: string, custom?: CustomLookup, n = 5): { id: string; name: string }[] {
  const words = idOrName.replace(/[_-]+/g, " ").trim();
  let hits = searchExercises({ query: words, custom });
  if (hits.length === 0) {
    // Fall back to any word matching (e.g. "barbell bench" → "Bench Press").
    const seen = new Set<string>();
    hits = words
      .split(/\s+/)
      .filter((w) => w.length > 2)
      .flatMap((w) => searchExercises({ query: w, custom }))
      .filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
  }
  return hits.slice(0, n).map((e) => ({ id: e.id, name: e.name }));
}

/** The exercise, or a `ToolFailure` that names close matches. */
export function requireExercise(id: string, custom?: CustomLookup): ExerciseDefinition {
  const def = getExercise(id, custom);
  if (def) return def;
  const suggestions = exerciseSuggestions(id, custom);
  throw new ToolFailure(
    `Unknown exercise id "${id.slice(0, 80)}".` +
      (suggestions.length
        ? ` Did you mean: ${suggestions.map((s) => `${s.id} (${s.name})`).join(", ")}?`
        : " Use search_exercises to find the id."),
  );
}

export function exerciseName(id: string, custom?: CustomLookup): string {
  return getExercise(id, custom)?.name ?? id;
}

/** "3 × 5 @ 100 kg" style set rendering. */
/** Distances in a strength session (carries, sleds, runs between stations) are always in metres. */
export function setLabel(s: { massKg: number; reps?: number | null; durationS?: number | null; distanceM?: number | null }, unit: MassUnit): string {
  const parts: string[] = [];
  if (s.reps != null) parts.push(`${s.reps} reps`);
  if (s.durationS != null) parts.push(`${Math.round(s.durationS)} s`);
  if (s.distanceM != null) parts.push(`${Math.round(s.distanceM)} m`);
  const load = s.massKg > 0 ? `${fmtMass(s.massKg, unit)} × ` : "";
  return load + (parts.join(", ") || "done");
}

/** 1st, 2nd, 3rd, 72nd … */
export function ordinal(n: number): string {
  const v = Math.round(n);
  const t = v % 100;
  const suffix = t >= 11 && t <= 13 ? "th" : v % 10 === 1 ? "st" : v % 10 === 2 ? "nd" : v % 10 === 3 ? "rd" : "th";
  return `${v}${suffix}`;
}

/** Collapse identical consecutive labels: ["a", "a", "b"] → ["a ×2", "b"]. */
export function groupLabels(labels: readonly string[]): string[] {
  const out: { label: string; n: number }[] = [];
  for (const l of labels) {
    const last = out[out.length - 1];
    if (last && last.label === l) last.n++;
    else out.push({ label: l, n: 1 });
  }
  return out.map((g) => (g.n > 1 ? `${g.label} ×${g.n}` : g.label));
}
