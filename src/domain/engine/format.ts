/**
 * One formatter for rep, time and distance targets, used by every rationale and summary string so
 * none of them renders a degenerate range ("8–8 reps", "hold 20–20 s").
 */
import type { ExerciseDefinition } from "../types";

/** What a target counts: reps, seconds (holds) or metres (carries). */
export type TargetUnit = "reps" | "seconds" | "metres";

/** The unit an exercise's targets are in, from its tracking. */
export function targetUnitFor(def: Pick<ExerciseDefinition, "tracking"> | null | undefined): TargetUnit {
  if (def?.tracking === "duration") return "seconds";
  if (def?.tracking === "carry") return "metres";
  return "reps";
}

const clean = (n: number) => String(Math.round(n * 10) / 10);

/** "8–12", or "8" when both ends agree (or are given in the wrong order). */
export function formatRange(min: number, max: number = min): string {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return Math.round(lo * 10) === Math.round(hi * 10) ? clean(lo) : `${clean(lo)}–${clean(hi)}`;
}

/**
 * A target with its unit: "8–12 reps", "1 rep", "20 s", "30–40 m". Takes a single number or a
 * `{ repMin, repMax }` range.
 */
export function formatTarget(target: number | { repMin: number; repMax: number }, unit: TargetUnit = "reps"): string {
  const [lo, hi] = typeof target === "number" ? [target, target] : [target.repMin, target.repMax];
  const text = formatRange(lo, hi);
  if (unit === "seconds") return `${text} s`;
  if (unit === "metres") return `${text} m`;
  return `${text} ${text === "1" ? "rep" : "reps"}`;
}
