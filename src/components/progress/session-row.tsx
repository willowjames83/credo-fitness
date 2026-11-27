import { Activity, Dumbbell, Flower2 } from "lucide-react";
import { formatDistance, type DistanceUnit, type MassUnit } from "@/domain";
import { fmtMinutes, fmtVolume } from "./format";
import type { SessionItem } from "./sessions";

export const SESSION_ICON = {
  strength: <Dumbbell />,
  cardio: <Activity />,
  mobility: <Flower2 />,
} as const;

/** One line under a session's name: sets, volume and time, or time and distance. */
export function sessionSummary(
  item: SessionItem,
  unit: MassUnit,
  distanceUnit: DistanceUnit,
): string {
  if (item.kind === "strength") {
    const parts = [`${item.sets} sets`];
    if (item.volumeKg > 0) parts.push(fmtVolume(item.volumeKg, unit));
    if (item.durationS) parts.push(fmtMinutes(item.durationS));
    return parts.join(" · ");
  }
  if (item.kind === "cardio") {
    const parts = [fmtMinutes(item.durationS)];
    if (item.distanceM) parts.push(formatDistance(item.distanceM, distanceUnit));
    return parts.join(" · ");
  }
  return fmtMinutes(item.durationS);
}
