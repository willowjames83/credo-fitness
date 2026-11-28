import { displayMassValue, rirPhrase, type ExerciseDefinition, type MassUnit, type NextStep, type PersonalRecord, type SessionOutcome, type WorkoutExercise, type WorkoutSet } from "@/domain";
import { formatClock } from "@/domain/engine/rest-timer";

type Tracking = ExerciseDefinition["tracking"];

/** "kg" / "lb", with "/hand" for per-side loads. */
export function loadUnitLabel(unit: MassUnit, perSide: boolean | undefined): string {
  return perSide ? `${unit} / hand` : unit;
}

/** Number only, in the display unit: 102.06 kg → "225" for lb. */
export function massNumber(kg: number, unit: MassUnit): string {
  const v = displayMassValue(kg, unit);
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

/** Compact set text: "225 × 8", "BW × 10", "BW+10 × 6", "45 s", "40 m · 32"; with units "225 lb × 8", "20 lb / hand × 9". The one way a set reads. */
export function setText(
  set: Pick<WorkoutSet, "massKg" | "reps" | "durationS" | "distanceM">,
  tracking: Tracking | undefined,
  unit: MassUnit,
  opts: { withUnit?: boolean; perSide?: boolean } = {},
): string {
  const load = set.massKg > 0 ? massNumber(set.massKg, unit) : null;
  const hand = opts.perSide && load ? " / hand" : "";
  switch (tracking) {
    case "duration":
      return `${load ? `${load} · ` : ""}${set.durationS ?? 0} s`;
    case "carry":
      return `${set.distanceM ?? 0} m${load ? ` · ${load}${opts.withUnit ? ` ${unit}` : ""}${hand}` : ""}`;
    case "bodyweight_reps":
      return `${load ? `BW+${load}` : "BW"} × ${set.reps ?? 0}`;
    default:
      return `${load ?? 0}${opts.withUnit && load ? ` ${unit}` : ""}${hand} × ${set.reps ?? 0}`;
  }
}

/** "3 × 8–10", "3 × 45 s", "2 × 40 m". */
export function targetText(target: WorkoutExercise["target"], tracking: Tracking | undefined): string {
  const range = target.repMin === target.repMax ? `${target.repMin}` : `${target.repMin}–${target.repMax}`;
  if (tracking === "duration") return `${target.sets} × ${range} s`;
  if (tracking === "carry") return `${target.sets} × ${range} m`;
  return `${target.sets} × ${range}`;
}

export function restText(s: number): string {
  return s < 60 ? `${s} s` : formatClock(s);
}

/** "1 h 05 min" / "42 min" for durations in seconds. */
export function durationText(totalS: number): string {
  const m = Math.max(0, Math.round(totalS / 60));
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}

/** Volume in the display unit, thousands separated. */
export function volumeText(kg: number, unit: MassUnit): string {
  return `${Math.round(displayMassValue(kg, unit)).toLocaleString("en-US")} ${unit}`;
}

/** The best effort of one session of an exercise, in the exercise's own terms. */
export function sessionBestText(
  h: { bestSet: { massKg: number; reps: number } | null; maxDurationS: number; maxDistanceM: number; topMassKg: number; sets: number },
  tracking: Tracking | undefined,
  unit: MassUnit,
): string {
  if (tracking === "duration") return setText({ massKg: h.topMassKg, durationS: h.maxDurationS }, tracking, unit);
  if (tracking === "carry") return setText({ massKg: h.topMassKg, distanceM: h.maxDistanceM }, tracking, unit);
  if (h.bestSet) return setText(h.bestSet, tracking, unit);
  return `${h.sets} sets`;
}

/**
 * The quiet line under a set: only what the row itself does not already say. The target shows
 * once the entered value is off it ("Aim 11"), the effort only when it differs from the
 * exercise's ("2–3 in reserve"); last time's set is what to beat ("Last 110 × 10").
 */
export function setAside(
  set: Pick<WorkoutSet, "kind" | "targetReps" | "targetRir" | "reps" | "durationS" | "distanceM">,
  tracking: Tracking | undefined,
  exerciseEffort: string | null,
): string | null {
  if (set.kind !== "working") return null;
  const parts: string[] = [];
  const amount = tracking === "duration" ? set.durationS : tracking === "carry" ? set.distanceM : set.reps;
  const u = tracking === "duration" ? " s" : tracking === "carry" ? " m" : "";
  if (set.targetReps != null && amount !== set.targetReps) parts.push(`Aim ${set.targetReps}${u}`);
  if (set.targetRir != null) {
    const effort = rirPhrase(set.targetRir);
    if (effort !== exerciseEffort) parts.push(effort);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** "60 → 62.5 kg", "8 → 9 reps", "40 → 45 s", "30 → 35 m" for a next-time step. */
export function nextStepText(step: NextStep, unit: MassUnit, perSide?: boolean): string {
  if (step.total && step.metric !== "load") {
    const d = step.to - step.from;
    const what = step.metric === "time" ? "s" : step.metric === "distance" ? "m" : d === 1 ? "rep" : "reps";
    return `+${d} ${what} total`;
  }
  switch (step.metric) {
    case "load":
      return `${massNumber(step.from, unit)} → ${massNumber(step.to, unit)} ${loadUnitLabel(unit, perSide)}`;
    case "time":
      return `${step.from} → ${step.to} s`;
    case "distance":
      return `${step.from} → ${step.to} m`;
    default:
      return `${step.from} → ${step.to} reps`;
  }
}

/**
 * The summary's one-line verdict from the session's own numbers. A whole session leads with its
 * targets, then records and the comparison with the last time this session was done: "Every
 * target hit · 2 new records · 6% more volume than last time". A session cut short leads with
 * what was done ("1 of 9 exercises · every target hit · a new record") and is not compared on
 * volume; neither is a whole session against a cut-short one.
 */
export function summaryHeadline(
  o: Pick<SessionOutcome, "targets" | "records" | "previous" | "volumeKg" | "workingSets"> & { skippedExercises?: number; exercises?: readonly unknown[] },
): string {
  const parts: string[] = [];
  const skipped = o.skippedExercises ?? 0;
  const done = o.exercises?.length ?? 0;
  if (skipped > 0) parts.push(`${done} of ${done + skipped} exercises`);
  const { hit, total } = o.targets;
  if (total > 0) parts.push(hit === total ? "every target hit" : `${hit} of ${total} targets hit`);
  else if (skipped === 0) parts.push(`${o.workingSets} working ${o.workingSets === 1 ? "set" : "sets"}`);
  if (o.records.length > 0) parts.push(o.records.length === 1 ? "a new record" : `${o.records.length} new records`);
  const comparable = skipped === 0 && (o.previous?.skippedExercises ?? 0) === 0;
  if (comparable && o.previous && o.previous.volumeKg > 0 && o.volumeKg > 0) {
    const change = Math.round((o.volumeKg / o.previous.volumeKg - 1) * 100);
    if (change >= 1) parts.push(`${change}% more volume than last time`);
    else if (change <= -1) parts.push(`${-change}% less volume than last time`);
    else parts.push("same volume as last time");
  }
  const line = parts.join(" · ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** Whole-number e1RM in the display unit. */
export function e1rmNumber(kg: number, unit: MassUnit): string {
  return String(Math.round(displayMassValue(kg, unit)));
}

/**
 * How a record reads in a list. An e1RM record: "95 kg", "est. 1RM", "+3 kg". A rep record
 * (accessory lifts): "12 reps", "rep record", "+2 reps" over the best before at that load.
 */
export function recordText(
  pr: Pick<PersonalRecord, "kind" | "e1rmKg" | "previousE1rmKg" | "set" | "previousReps">,
  unit: MassUnit,
): { value: string; label: string; gain: string | null } {
  if (pr.kind === "reps") {
    const gain = pr.previousReps != null ? pr.set.reps - pr.previousReps : 0;
    return { value: `${pr.set.reps} reps`, label: "rep record", gain: gain > 0 ? `+${gain} ${gain === 1 ? "rep" : "reps"}` : null };
  }
  const gain = pr.previousE1rmKg != null ? displayMassValue(pr.e1rmKg - pr.previousE1rmKg, unit) : 0;
  return {
    value: `${e1rmNumber(pr.e1rmKg, unit)} ${unit}`,
    label: "est. 1RM",
    gain: gain > 0 ? `+${Math.max(1, Math.round(gain))} ${unit}` : null,
  };
}
