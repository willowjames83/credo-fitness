import type { CardioSession, DistanceUnit } from "@/domain/types";
import { formatDistance, formatPace, formatSplit500, toDisplayDistance } from "@/domain/units";
import { PACED } from "./meta";

/** "50 min", "1 h 05 min". */
export function formatMinutes(totalS: number): string {
  const m = Math.round(totalS / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}

/** Pace for runs and walks, /500 m splits for rowing, speed for everything else. */
export function paceText(
  s: Pick<CardioSession, "type" | "durationS" | "distanceM">,
  unit: DistanceUnit,
): string | null {
  if (!s.distanceM || s.distanceM <= 0 || s.durationS <= 0) return null;
  if (s.type === "row") return formatSplit500(s.durationS, s.distanceM);
  if (PACED.has(s.type) || s.type === "swim") return formatPace(s.durationS, s.distanceM, unit);
  const speed = toDisplayDistance(s.distanceM, unit) / (s.durationS / 3600);
  return `${speed.toFixed(1)} ${unit === "km" ? "km/h" : "mph"}`;
}

export function sessionDetail(s: CardioSession, unit: DistanceUnit): string {
  const parts = [formatMinutes(s.durationS)];
  if (s.distanceM && s.distanceM > 0) parts.push(formatDistance(s.distanceM, unit));
  const pace = paceText(s, unit);
  if (pace) parts.push(pace);
  if (s.avgHr) parts.push(`${s.avgHr} bpm`);
  return parts.join(" · ");
}

export function shortDate(t: number, now: number): string {
  const d = new Date(t);
  const today = new Date(now);
  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(today.getDate() - 1);
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (sameDay(d, today)) return `Today, ${time}`;
  if (sameDay(d, yesterday)) return `Yesterday, ${time}`;
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}),
  });
}
