/**
 * Pure state logic for the guided routine player. A routine is flattened into an ordered list
 * of steps (one per drill, set and side) that the UI walks through, running a countdown for
 * timed steps and showing a rep target for counted ones.
 */
import { DRILL_BY_ID, type MobilityRoutine, type MobilityRoutineItem } from "../catalog/mobility";
import type { MobilityDrill } from "../types";

export type StepSide = "left" | "right";

export interface PlayerStep {
  /** Position in the flat step list. */
  index: number;
  /** Position of the source item in `routine.items`. */
  itemIndex: number;
  drillId: string;
  name: string;
  drillKind: MobilityDrill["kind"];
  /** Set when the drill is performed per side. */
  side: StepSide | null;
  /** 0-based set number within the item. */
  setIndex: number;
  setCount: number;
  kind: "timed" | "reps";
  /** Countdown length for timed steps, otherwise null. */
  durationS: number | null;
  /** Rep target for counted steps, otherwise null. */
  reps: number | null;
  /** Expected time for the step: the countdown, or reps × seconds per rep. */
  estimatedS: number;
  cues: string[];
}

/** Typical seconds per rep for counted drills that are slower than the 3-second default. */
const REP_SECONDS: Readonly<Record<string, number>> = {
  mcgill_curlup: 10, // 10-second hold per rep
  bird_dog: 10, // 10-second hold per rep
  hip_cars: 15,
  shoulder_cars: 12,
  worlds_greatest_stretch: 12,
  inchworm: 10,
  star_reach: 10,
  physiological_sigh: 8,
  cossack_squat: 5,
  single_leg_rdl_reach: 5,
  thread_the_needle: 5,
  cat_cow: 5,
  hip_90_90: 5,
  adductor_rockback: 4,
  open_book: 4,
  thoracic_rotation: 4,
  dead_bug: 4,
  tandem_walk: 2,
  pogo_hops: 1,
};
const DEFAULT_REP_SECONDS = 3;

/** Expected seconds for one rep of a drill. */
export function repSeconds(drillId: string): number {
  return REP_SECONDS[drillId] ?? DEFAULT_REP_SECONDS;
}

/** The dose an item resolves to: an explicit override first, then the drill's default. */
export function resolveDose(
  drill: MobilityDrill,
  item: MobilityRoutineItem,
): { kind: "timed"; durationS: number } | { kind: "reps"; reps: number } {
  if (item.durationS !== undefined) return { kind: "timed", durationS: item.durationS };
  if (item.reps !== undefined) return { kind: "reps", reps: item.reps };
  if (drill.durationS !== undefined) return { kind: "timed", durationS: drill.durationS };
  if (drill.reps !== undefined) return { kind: "reps", reps: drill.reps };
  throw new Error(`Drill "${drill.id}" has no duration or rep count`);
}

/** Expected seconds for a whole routine item, across all its sets and sides. */
export function itemDurationS(
  item: MobilityRoutineItem,
  drills: Readonly<Record<string, MobilityDrill>> = DRILL_BY_ID,
): number {
  const drill = lookup(drills, item.drillId);
  const dose = resolveDose(drill, item);
  const once = dose.kind === "timed" ? dose.durationS : dose.reps * repSeconds(drill.id);
  return once * (item.sets ?? 1) * (drill.perSide ? 2 : 1);
}

function lookup(drills: Readonly<Record<string, MobilityDrill>>, id: string): MobilityDrill {
  const drill = drills[id];
  if (!drill) throw new Error(`Unknown drill "${id}"`);
  return drill;
}

/**
 * Flattens a routine into ordered steps. Each set of a per-side drill becomes a left step
 * followed by a right step. Throws on an unknown drill id or an invalid dose.
 */
export function buildSteps(
  routine: Pick<MobilityRoutine, "items">,
  drills: Readonly<Record<string, MobilityDrill>> = DRILL_BY_ID,
): PlayerStep[] {
  const steps: PlayerStep[] = [];
  routine.items.forEach((item, itemIndex) => {
    const drill = lookup(drills, item.drillId);
    const dose = resolveDose(drill, item);
    const setCount = item.sets ?? 1;
    const amount = dose.kind === "timed" ? dose.durationS : dose.reps;
    if (!Number.isInteger(setCount) || setCount < 1) {
      throw new Error(`Invalid set count ${setCount} for drill "${drill.id}"`);
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error(`Invalid dose ${amount} for drill "${drill.id}"`);
    }
    const sides: Array<StepSide | null> = drill.perSide ? ["left", "right"] : [null];
    for (let setIndex = 0; setIndex < setCount; setIndex++) {
      for (const side of sides) {
        steps.push({
          index: steps.length,
          itemIndex,
          drillId: drill.id,
          name: drill.name,
          drillKind: drill.kind,
          side,
          setIndex,
          setCount,
          kind: dose.kind,
          durationS: dose.kind === "timed" ? dose.durationS : null,
          reps: dose.kind === "reps" ? dose.reps : null,
          estimatedS: dose.kind === "timed" ? dose.durationS : dose.reps * repSeconds(drill.id),
          cues: drill.cues,
        });
      }
    }
  });
  return steps;
}

/** Expected total seconds for a list of steps. */
export function totalDurationS(steps: readonly PlayerStep[]): number {
  return steps.reduce((sum, step) => sum + step.estimatedS, 0);
}

/** Expected seconds elapsed before step `index` begins. */
export function stepStartS(steps: readonly PlayerStep[], index: number): number {
  return totalDurationS(steps.slice(0, Math.max(0, index)));
}

/** Expected seconds left from the start of step `index` to the end of the routine. */
export function remainingDurationS(steps: readonly PlayerStep[], index: number): number {
  return totalDurationS(steps) - stepStartS(steps, index);
}

/** Fraction of the routine completed once `completedSteps` steps are done, 0–1. */
export function progressFraction(steps: readonly PlayerStep[], completedSteps: number): number {
  const total = totalDurationS(steps);
  if (total === 0) return 1;
  return Math.min(1, Math.max(0, stepStartS(steps, completedSteps) / total));
}

/** Unique drill ids in routine order, for `MobilitySession.drillIds`. */
export function routineDrillIds(routine: Pick<MobilityRoutine, "items">): string[] {
  return [...new Set(routine.items.map((item) => item.drillId))];
}

/** Short human label for a step's side and set, e.g. "Left · set 2 of 3". */
export function stepLabel(step: PlayerStep): string {
  const parts: string[] = [];
  if (step.side) parts.push(step.side === "left" ? "Left" : "Right");
  if (step.setCount > 1) parts.push(`set ${step.setIndex + 1} of ${step.setCount}`);
  return parts.join(" · ");
}
