/** Current values that several features read. */
import { isLive } from "../records";
import type { Timestamp, UserData } from "../types";
import { dayKey } from "../units";

/**
 * Bodyweight at `asOf`: the latest `weight` body metric on or before that day, unless the
 * profile weight was edited more recently (and that edit is already in the past). Falls back
 * to the profile weight, then to the most recent workout's recorded bodyweight; 0 if none.
 */
export function currentBodyMassKg(data: Pick<UserData, "profile" | "bodyMetrics" | "workouts">, asOf: Timestamp): number {
  const today = dayKey(asOf);
  let latest: (typeof data.bodyMetrics)[number] | null = null;
  for (const m of data.bodyMetrics) {
    if (!isLive(m) || m.kind !== "weight" || m.day > today || !(m.value > 0)) continue;
    if (!latest || m.day > latest.day || (m.day === latest.day && m.updatedAt > latest.updatedAt)) latest = m;
  }
  const profile = data.profile;
  if (latest && (!profile || latest.updatedAt >= profile.updatedAt || profile.updatedAt > asOf)) return latest.value;
  if (profile && profile.massKg > 0) return profile.massKg;
  if (latest) return latest.value;
  const w = [...data.workouts].filter((x) => isLive(x) && x.startedAt <= asOf && x.bodyMassKg > 0).sort((a, b) => b.startedAt - a.startedAt)[0];
  return w?.bodyMassKg ?? 0;
}

/** Latest body metric of a kind on or before `asOf` (e.g. resting heart rate). */
export function latestBodyMetric(
  data: Pick<UserData, "bodyMetrics">,
  kind: UserData["bodyMetrics"][number]["kind"],
  asOf: Timestamp,
): { value: number; day: string } | null {
  const today = dayKey(asOf);
  let best: { value: number; day: string; updatedAt: number } | null = null;
  for (const m of data.bodyMetrics) {
    if (!isLive(m) || m.kind !== kind || m.day > today) continue;
    if (!best || m.day > best.day || (m.day === best.day && m.updatedAt > best.updatedAt)) best = { value: m.value, day: m.day, updatedAt: m.updatedAt };
  }
  return best ? { value: best.value, day: best.day } : null;
}
