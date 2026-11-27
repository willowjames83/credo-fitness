"use client";

import {
  buildIntervalPlan,
  type IntervalPlan,
  type IntervalPlanOptions,
} from "@/domain/cardio/protocols";
import { startClock, type RunClock } from "@/domain/cardio/run-clock";
import type { CardioProtocol, CardioType } from "@/domain/types";
import { createLocalStore } from "./local-store";

/** The running cardio session, persisted locally so it survives a reload or a closed tab. */
export interface LiveCardio {
  v: 1;
  type: CardioType;
  protocol: CardioProtocol;
  options: IntervalPlanOptions;
  clock: RunClock;
  /** Set when the user ends the session (or the plan runs out) and the save sheet is showing. */
  endedAt: number | null;
}

function isLiveCardio(v: unknown): v is LiveCardio {
  const x = v as LiveCardio;
  return (
    !!x &&
    x.v === 1 &&
    typeof x.type === "string" &&
    typeof x.protocol === "string" &&
    !!x.clock &&
    typeof x.clock.startedAt === "number"
  );
}

export const liveCardio = createLocalStore<LiveCardio>("credo.cardio.live", isLiveCardio);

export const LIVE_CARDIO_PATH = "/app/train/cardio/live";

export function startLiveCardio(
  type: CardioType,
  protocol: CardioProtocol,
  options: IntervalPlanOptions,
): void {
  liveCardio.set({ v: 1, type, protocol, options, clock: startClock(Date.now()), endedAt: null });
}

export function planFor(live: Pick<LiveCardio, "protocol" | "options">): IntervalPlan | null {
  try {
    return buildIntervalPlan(live.protocol, live.options);
  } catch {
    return null;
  }
}
