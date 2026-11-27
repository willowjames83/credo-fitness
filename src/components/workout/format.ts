import { displayMassValue, formatMass, type ExerciseDefinition, type MassUnit, type PersonalRecord, type WorkoutExercise, type WorkoutSet } from "@/domain";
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

/** Compact set text: "225 × 8", "BW × 10", "BW+10 × 6", "45 s", "40 m · 32/hand". */
export function setText(
  set: Pick<WorkoutSet, "massKg" | "reps" | "durationS" | "distanceM">,
  tracking: Tracking | undefined,
  unit: MassUnit,
  opts: { withUnit?: boolean } = {},
): string {
  const load = set.massKg > 0 ? massNumber(set.massKg, unit) : null;
  switch (tracking) {
    case "duration":
      return `${load ? `${load} · ` : ""}${set.durationS ?? 0} s`;
    case "carry":
      return `${set.distanceM ?? 0} m${load ? ` · ${load}` : ""}`;
    case "bodyweight_reps":
      return `${load ? `BW+${load}` : "BW"} × ${set.reps ?? 0}`;
    default:
      return `${load ?? 0}${opts.withUnit && load ? ` ${unit}` : ""} × ${set.reps ?? 0}`;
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

/** "Recommended 185 lb" style load, or null when unloaded. */
export function loadText(kg: number | null | undefined, unit: MassUnit, perSide?: boolean): string | null {
  if (kg == null || kg <= 0) return null;
  return `${formatMass(kg, unit)}${perSide ? " / hand" : ""}`;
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
