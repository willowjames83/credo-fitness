import {
  Bike,
  Footprints,
  HeartPulse,
  Mountain,
  Backpack,
  PersonStanding,
  Waves,
  TrendingUp,
  Activity,
  Ship,
  type LucideIcon,
} from "lucide-react";
import type { CardioProtocol, CardioType } from "@/domain/types";

export const ACTIVITIES: Array<{ value: CardioType; label: string; icon: LucideIcon }> = [
  { value: "run", label: "Run", icon: PersonStanding },
  { value: "walk", label: "Walk", icon: Footprints },
  { value: "hike", label: "Hike", icon: Mountain },
  { value: "cycle", label: "Cycle", icon: Bike },
  { value: "row", label: "Row", icon: Ship },
  { value: "swim", label: "Swim", icon: Waves },
  { value: "elliptical", label: "Elliptical", icon: Activity },
  { value: "stairs", label: "Stairs", icon: TrendingUp },
  { value: "ruck", label: "Ruck", icon: Backpack },
  { value: "other", label: "Other", icon: HeartPulse },
];

export const ACTIVITY_BY_ID = Object.fromEntries(ACTIVITIES.map((a) => [a.value, a])) as Record<
  CardioType,
  (typeof ACTIVITIES)[number]
>;

export const PROTOCOL_SHORT: Record<CardioProtocol, string> = {
  zone2: "Zone 2",
  norwegian_4x4: "4×4",
  intervals: "HIIT",
  tempo: "Tempo",
  free: "Free",
};

/** What each heart-rate zone is for, in a word or two. */
export const ZONE_NAMES = ["Recovery", "Aerobic base", "Tempo", "Threshold", "Maximum"] as const;

export const ZONE_BG = ["bg-zone-1", "bg-zone-2", "bg-zone-3", "bg-zone-4", "bg-zone-5"] as const;
export const ZONE_VAR = [
  "var(--zone-1)",
  "var(--zone-2)",
  "var(--zone-3)",
  "var(--zone-4)",
  "var(--zone-5)",
] as const;

/** Activities where pace per distance unit reads naturally; rowing uses /500 m splits. */
export const PACED: ReadonlySet<CardioType> = new Set(["run", "walk", "hike", "ruck"]);

/**
 * A session's title: "Zone 2 · Cycle", or just "Zone 2" / "HIIT" when no activity was given (a
 * quick log), and the activity alone for an open session ("Run"; "Other cardio" with neither).
 */
export function cardioTitle(s: { protocol: CardioProtocol; type: CardioType }, protocolName: string): string {
  const activity = ACTIVITY_BY_ID[s.type] ?? ACTIVITY_BY_ID.other;
  if (s.protocol === "free") return s.type === "other" ? "Other cardio" : activity.label;
  return s.type === "other" ? protocolName : `${protocolName} · ${activity.label}`;
}
