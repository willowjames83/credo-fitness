"use client";

import { createLocalStore } from "@/components/cardio/local-store";
import type { MobilityRoutine } from "@/domain/catalog/mobility";
import { buildSteps } from "@/domain/stability/player";
import { startRun, type RoutineRun } from "@/domain/stability/runner";
import type { MobilityDrill } from "@/domain/types";

/** The routine being played, persisted so the player survives a reload. */
export interface PlayerState {
  v: 1;
  routine: MobilityRoutine;
  /** "warmup" for today's generated warm-up (linked to the next workout). */
  source: "warmup" | "routine";
  run: RoutineRun;
  /** Id of the saved MobilitySession once finished, so it is written exactly once. */
  savedId: string | null;
  /** The workout the warm-up was linked to, if one was already active. */
  linkedWorkoutId: string | null;
}

function isPlayerState(v: unknown): v is PlayerState {
  const x = v as PlayerState;
  return (
    !!x &&
    x.v === 1 &&
    !!x.routine &&
    Array.isArray(x.routine.items) &&
    !!x.run &&
    typeof x.run.startedAt === "number"
  );
}

export const playerStore = createLocalStore<PlayerState>("credo.stability.player", isPlayerState);

export const PLAYER_PATH = "/app/train/stability/play";

export function startRoutine(routine: MobilityRoutine, source: PlayerState["source"]): void {
  const steps = buildSteps(routine);
  playerStore.set({
    v: 1,
    routine,
    source,
    run: startRun(steps, Date.now()),
    savedId: null,
    linkedWorkoutId: null,
  });
}

export const KIND_LABEL: Record<MobilityRoutine["kind"], string> = {
  warmup: "Warm-up",
  mobility: "Mobility",
  stretch: "Stretch",
  foam_roll: "Foam roll",
  yoga: "Yoga",
  balance: "Balance",
};

export const DRILL_KIND_LABEL: Record<MobilityDrill["kind"], string> = {
  activation: "Activation",
  mobility: "Mobility",
  stretch: "Stretch",
  foam_roll: "Foam roll",
  balance: "Balance",
  breath: "Breathing",
};

export const REGION_LABEL: Record<string, string> = {
  legs: "Legs",
  back: "Back",
  chest: "Chest",
  shoulders: "Shoulders",
  arms: "Arms",
  core: "Core",
};

/** "30 s", "10 reps", "5 reps / side", "10 s × 3 / side". */
export function doseText(
  item: { durationS?: number; reps?: number; sets?: number },
  drill: Pick<MobilityDrill, "durationS" | "reps" | "perSide">,
): string {
  const d = item.durationS ?? (item.reps === undefined ? drill.durationS : undefined);
  const r = item.reps ?? (d === undefined ? drill.reps : undefined);
  let text = d !== undefined ? `${d} s` : `${r} reps`;
  if (item.sets && item.sets > 1) text += ` × ${item.sets}`;
  if (drill.perSide) text += " / side";
  return text;
}
