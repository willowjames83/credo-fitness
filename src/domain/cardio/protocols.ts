/**
 * Guided cardio protocols and a pure interval-plan builder.
 *
 * Zones follow the common five-zone heart-rate model (percent of max heart rate):
 * 1 = 50–60%, 2 = 60–70%, 3 = 70–80%, 4 = 80–90%, 5 = 90–100%.
 *
 * A plan is an ordered list of segments. The timer UI runs it with `segmentAt`, and when a guided
 * session finishes `zoneSecondsFromPlan` gives the zone breakdown to store on the session when
 * no heart-rate data was recorded.
 */
import type { CardioProtocol } from "../types";

export type HrZone = 1 | 2 | 3 | 4 | 5;
export type SegmentKind = "warmup" | "work" | "recover" | "cooldown" | "steady";

export interface IntervalSegment {
  label: string;
  kind: SegmentKind;
  durationS: number;
  /** Zone to aim for, or null for unguided effort (`free`). */
  targetZone: HrZone | null;
  /** Acceptable zone range, e.g. [4, 5] for Norwegian 4×4 work. Null when `targetZone` is null. */
  zoneRange: [HrZone, HrZone] | null;
  /** Seconds from the start of the plan to the start of this segment. */
  startS: number;
  /** 1-based round for work and recover segments, otherwise null. */
  round: number | null;
}

export interface IntervalPlan {
  protocol: CardioProtocol;
  segments: IntervalSegment[];
  totalDurationS: number;
}

/** Structure overrides. Durations in seconds; 0 removes an optional segment. */
export interface IntervalPlanOptions {
  warmupS?: number;
  cooldownS?: number;
  /** Main steady block for `zone2`, `tempo` and `free`. */
  durationS?: number;
  /** Work interval for `norwegian_4x4` and `intervals`. */
  workS?: number;
  /** Recovery after each work interval. */
  recoverS?: number;
  rounds?: number;
}

export interface ProtocolStructure {
  warmupS: number;
  cooldownS: number;
  /** Steady block length (steady protocols) — null for interval protocols. */
  durationS: number | null;
  workS: number | null;
  recoverS: number | null;
  rounds: number | null;
}

export interface CardioProtocolDefinition {
  id: CardioProtocol;
  name: string;
  /** One-line description for pickers. */
  summary: string;
  /** Why to do it. */
  purpose: string;
  /** How it should feel, as short cues shown during the session. */
  feel: string[];
  /** Main target zone (work zone for interval protocols), or null for free sessions. */
  targetZone: HrZone | null;
  zoneRange: [HrZone, HrZone] | null;
  structure: ProtocolStructure;
  /** Which `IntervalPlanOptions` the user may change. */
  configurable: Array<keyof IntervalPlanOptions>;
}

const MIN = 60;

export const CARDIO_PROTOCOLS: Record<CardioProtocol, CardioProtocolDefinition> = {
  zone2: {
    id: "zone2",
    name: "Zone 2",
    summary: "Steady, conversational aerobic work. 45 minutes by default.",
    purpose:
      "Builds the aerobic base: more mitochondria, better fat use and a stronger heart at low stress. Aim for most of your weekly cardio here, about 80% of it.",
    feel: [
      "You can speak in full sentences but would rather not sing.",
      "Breathing is deeper than at rest but steady, ideally through your nose.",
      "If you have to stop talking to breathe, slow down.",
      "It should feel easy enough to repeat tomorrow.",
    ],
    targetZone: 2,
    zoneRange: [2, 2],
    structure: {
      warmupS: 0,
      cooldownS: 0,
      durationS: 45 * MIN,
      workS: null,
      recoverS: null,
      rounds: null,
    },
    configurable: ["durationS", "warmupS", "cooldownS"],
  },
  norwegian_4x4: {
    id: "norwegian_4x4",
    name: "Norwegian 4×4",
    summary:
      "4 × 4 minutes hard with 3 minutes easy between. 43 minutes including warm-up and cool-down.",
    purpose:
      "The most studied interval protocol for raising VO₂ max, one of the strongest predictors of longevity. Once a week is enough alongside Zone 2 work.",
    feel: [
      "Work intervals are hard but sustainable for all four minutes, around 85–95% of max heart rate.",
      "By the last minute of each interval you can only say a few words.",
      "Recoveries are active: keep moving at an easy pace and let your breathing settle.",
      "If you cannot finish the fourth interval at the same pace, start the next session a little easier.",
    ],
    targetZone: 4,
    zoneRange: [4, 5],
    structure: {
      warmupS: 10 * MIN,
      cooldownS: 5 * MIN,
      durationS: null,
      workS: 4 * MIN,
      recoverS: 3 * MIN,
      rounds: 4,
    },
    configurable: ["warmupS", "cooldownS"],
  },
  intervals: {
    id: "intervals",
    name: "Intervals",
    summary: "Your own work and rest intervals. 10 × 1 minute hard, 1 minute easy by default.",
    purpose:
      "Short, hard repeats that build top-end fitness and speed. Choose the work, rest and number of rounds to suit your training.",
    feel: [
      "Work intervals are near your maximum sustainable effort for their length.",
      "Shorter intervals can be harder; longer ones should feel like a strong, even push.",
      "Rest easy enough that every interval is as good as the first.",
    ],
    targetZone: 5,
    zoneRange: [4, 5],
    structure: {
      warmupS: 10 * MIN,
      cooldownS: 5 * MIN,
      durationS: null,
      workS: 1 * MIN,
      recoverS: 1 * MIN,
      rounds: 10,
    },
    configurable: ["workS", "recoverS", "rounds", "warmupS", "cooldownS"],
  },
  tempo: {
    id: "tempo",
    name: "Tempo",
    summary: "A sustained, comfortably hard effort. 20 minutes between warm-up and cool-down.",
    purpose:
      "Raises the pace you can hold before fatigue builds quickly, bridging easy aerobic work and hard intervals.",
    feel: [
      "Comfortably hard: you can speak in short phrases, not full sentences.",
      "Breathing is quick and rhythmic but under control.",
      "Hold an even effort from start to finish; do not let it turn into a race.",
    ],
    targetZone: 3,
    zoneRange: [3, 4],
    structure: {
      warmupS: 10 * MIN,
      cooldownS: 5 * MIN,
      durationS: 20 * MIN,
      workS: null,
      recoverS: null,
      rounds: null,
    },
    configurable: ["durationS", "warmupS", "cooldownS"],
  },
  free: {
    id: "free",
    name: "Free session",
    summary: "An open timer for any activity, at any effort.",
    purpose: "For walks, hikes, classes and sport: anything that does not follow a set structure.",
    feel: [
      "Go by feel and enjoy it.",
      "Log your effort afterwards so your weekly totals stay accurate.",
    ],
    targetZone: null,
    zoneRange: null,
    structure: {
      warmupS: 0,
      cooldownS: 0,
      durationS: 30 * MIN,
      workS: null,
      recoverS: null,
      rounds: null,
    },
    configurable: ["durationS"],
  },
};

export const CARDIO_PROTOCOL_LIST: CardioProtocolDefinition[] = [
  CARDIO_PROTOCOLS.zone2,
  CARDIO_PROTOCOLS.norwegian_4x4,
  CARDIO_PROTOCOLS.intervals,
  CARDIO_PROTOCOLS.tempo,
  CARDIO_PROTOCOLS.free,
];

const MAX_ROUNDS = 50;
const MAX_SEGMENT_S = 6 * 60 * MIN;

/** Rounds to whole seconds and checks the range (0 allowed only for optional segments). */
function checkSeconds(name: string, value: number, allowZero: boolean): number {
  const min = allowZero ? 0 : 1;
  const rounded = Math.round(value);
  if (!Number.isFinite(value) || rounded < min || rounded > MAX_SEGMENT_S) {
    throw new RangeError(`${name} must be ${min}–${MAX_SEGMENT_S} seconds, got ${value}`);
  }
  return rounded;
}

function seg(
  label: string,
  kind: SegmentKind,
  durationS: number,
  targetZone: HrZone | null,
  zoneRange: [HrZone, HrZone] | null,
  round: number | null = null,
): Omit<IntervalSegment, "startS"> {
  return { label, kind, durationS, targetZone, zoneRange, round };
}

/**
 * Builds the ordered segments for a protocol. Options override the protocol's default structure
 * (only fields that apply to the protocol are used). Throws `RangeError` on invalid values.
 */
export function buildIntervalPlan(
  protocol: CardioProtocol,
  options: IntervalPlanOptions = {},
): IntervalPlan {
  const def = CARDIO_PROTOCOLS[protocol];
  if (!def) throw new RangeError(`Unknown cardio protocol "${protocol}"`);
  const s = def.structure;
  const warmupS = checkSeconds("warmupS", options.warmupS ?? s.warmupS, true);
  const cooldownS = checkSeconds("cooldownS", options.cooldownS ?? s.cooldownS, true);

  const parts: Array<Omit<IntervalSegment, "startS">> = [];
  if (warmupS > 0) parts.push(seg("Warm-up", "warmup", warmupS, 2, [1, 2]));

  if (s.workS !== null && s.recoverS !== null && s.rounds !== null) {
    const workS = checkSeconds("workS", options.workS ?? s.workS, false);
    const recoverS = checkSeconds("recoverS", options.recoverS ?? s.recoverS, true);
    const rounds = options.rounds ?? s.rounds;
    if (!Number.isInteger(rounds) || rounds < 1 || rounds > MAX_ROUNDS) {
      throw new RangeError(`rounds must be a whole number from 1 to ${MAX_ROUNDS}, got ${rounds}`);
    }
    for (let round = 1; round <= rounds; round++) {
      parts.push(
        seg(`Interval ${round} of ${rounds}`, "work", workS, def.targetZone, def.zoneRange, round),
      );
      // Every round ends with an easy recovery, the last one leading into the cool-down.
      if (recoverS > 0)
        parts.push(seg(`Recovery ${round} of ${rounds}`, "recover", recoverS, 2, [1, 2], round));
    }
  } else {
    const durationS = checkSeconds("durationS", options.durationS ?? s.durationS!, false);
    const kind: SegmentKind = protocol === "tempo" ? "work" : "steady";
    parts.push(seg(def.name, kind, durationS, def.targetZone, def.zoneRange));
  }

  if (cooldownS > 0) parts.push(seg("Cool-down", "cooldown", cooldownS, 1, [1, 2]));

  let startS = 0;
  const segments = parts.map((part) => {
    const segment: IntervalSegment = { ...part, startS };
    startS += part.durationS;
    return segment;
  });
  return { protocol, segments, totalDurationS: startS };
}

export interface SegmentPosition {
  /** Index of the current segment (the last one once the plan is done). */
  index: number;
  segment: IntervalSegment;
  /** Seconds into the current segment. */
  elapsedInSegmentS: number;
  /** Seconds left in the current segment. */
  remainingInSegmentS: number;
  /** Seconds left in the whole plan. */
  remainingTotalS: number;
  next: IntervalSegment | null;
  done: boolean;
}

/**
 * Where a plan is after `elapsedS` seconds. A segment owns the half-open range
 * [startS, startS + durationS): at exactly a boundary the next segment has begun with its full
 * time left. Negative elapsed time clamps to the start; at or past the end the plan is done.
 * Returns null for an empty plan.
 */
export function segmentAt(plan: IntervalPlan, elapsedS: number): SegmentPosition | null {
  const { segments, totalDurationS } = plan;
  if (segments.length === 0) return null;
  const t = Number.isFinite(elapsedS) ? Math.max(0, elapsedS) : 0;

  if (t >= totalDurationS) {
    const index = segments.length - 1;
    const segment = segments[index]!;
    return {
      index,
      segment,
      elapsedInSegmentS: segment.durationS,
      remainingInSegmentS: 0,
      remainingTotalS: 0,
      next: null,
      done: true,
    };
  }

  // Binary search for the last segment starting at or before t.
  let lo = 0;
  let hi = segments.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (segments[mid]!.startS <= t) lo = mid;
    else hi = mid - 1;
  }
  const segment = segments[lo]!;
  const elapsedInSegmentS = t - segment.startS;
  return {
    index: lo,
    segment,
    elapsedInSegmentS,
    remainingInSegmentS: segment.durationS - elapsedInSegmentS,
    remainingTotalS: totalDurationS - t,
    next: segments[lo + 1] ?? null,
    done: false,
  };
}

/**
 * Seconds per heart-rate zone (zones 1–5) implied by a plan, for a guided session recorded
 * without a heart-rate monitor. Pass `elapsedS` when the session was stopped early; only the time
 * actually completed is counted. Segments without a target zone (`free`) are not counted.
 */
export function zoneSecondsFromPlan(
  plan: IntervalPlan,
  elapsedS: number = plan.totalDurationS,
): [number, number, number, number, number] {
  const zones: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  const limit = Math.min(
    Math.max(0, Number.isFinite(elapsedS) ? elapsedS : 0),
    plan.totalDurationS,
  );
  for (const segment of plan.segments) {
    const seconds = Math.min(segment.durationS, Math.max(0, limit - segment.startS));
    if (seconds > 0 && segment.targetZone !== null) zones[segment.targetZone - 1]! += seconds;
  }
  return zones;
}
