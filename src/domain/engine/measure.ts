/**
 * The one number a lift is measured by, everywhere it appears (records, the session summary,
 * Lifts, the exercise page, Today, history, share cards, the coach and MCP).
 *
 *  - "e1rm": loaded compound strength lifts (squats, presses, rows, hinges). An estimated 1RM
 *    from load × reps is meaningful here and lets sets at different rep counts be compared.
 *  - "load": power work (swings, jumps, throws, cleans). The point is a crisp, fast set at the
 *    prescribed reps; a 1RM estimate from 10 swings means nothing. Measured by the heaviest load
 *    moved for the prescribed reps; a record is a heavier load at those reps.
 *  - "best_set": isolation and small accessory work (curls, raises, kickbacks). Measured by the
 *    best set itself ("20 lb × 12"); progress is more load, or more reps at the same load.
 *  - "reps", "duration", "distance": bodyweight reps, holds and carries.
 *
 * Decided by the exercise definition alone, never by the role a session gave it, so one lift has
 * one measure on every screen.
 */
import type { ExerciseDefinition } from "../types";
import { isPower } from "./roles";

export type LiftMeasure = "e1rm" | "load" | "best_set" | "reps" | "duration" | "distance";

export function liftMeasure(
  def: Pick<ExerciseDefinition, "tracking" | "compound" | "pattern" | "tags"> | null | undefined,
): LiftMeasure {
  if (!def) return "e1rm";
  switch (def.tracking) {
    case "bodyweight_reps":
      return "reps";
    case "duration":
      return "duration";
    case "carry":
      return "distance";
    default:
      if (isPower(def as ExerciseDefinition)) return "load";
      return def.compound ? "e1rm" : "best_set";
  }
}

/** True when the lift's progress is a loaded set judged as a set (power and accessory work), not an e1RM. */
export function measuredBySet(measure: LiftMeasure): boolean {
  return measure === "load" || measure === "best_set";
}
