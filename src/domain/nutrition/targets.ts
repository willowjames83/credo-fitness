/**
 * Protein — the one nutrition number Credo tracks. No calories, carbs, fat or TDEE.
 *
 * Target: 2.2 g/kg (1 g/lb) of bodyweight for muscle and strength goals, 1.8 g/kg (0.8 g/lb)
 * otherwise, rounded to 5 g. A manual override in preferences wins.
 */
import { isLive } from "../records";
import { currentBodyMassKg } from "../selectors/current";
import type { DayKey, Preferences, Profile, ProteinEntry, Timestamp, UserData } from "../types";

export const PROTEIN_G_PER_KG = { high: 2.2, standard: 1.8 } as const;

export function proteinGramsPerKg(goal: Profile["goal"]): number {
  return goal === "build_muscle" || goal === "increase_strength" ? PROTEIN_G_PER_KG.high : PROTEIN_G_PER_KG.standard;
}

/** Daily protein target in grams (manual override, else bodyweight × goal factor, rounded to 5 g). */
export function proteinTargetG(
  profile: Pick<Profile, "goal"> | null,
  preferences: Pick<Preferences, "proteinTargetG"> | null,
  massKg: number,
): number {
  const manual = preferences?.proteinTargetG;
  if (manual != null && manual > 0) return Math.round(manual);
  if (!profile || !(massKg > 0)) return 0;
  return Math.round((massKg * proteinGramsPerKg(profile.goal)) / 5) * 5;
}

/** Where the target came from, for the "why" line in settings. */
export function proteinTargetSource(preferences: Pick<Preferences, "proteinTargetG"> | null): "manual" | "computed" {
  return preferences?.proteinTargetG != null && preferences.proteinTargetG > 0 ? "manual" : "computed";
}

/** Total grams per day for live entries. */
export function proteinByDay(entries: readonly ProteinEntry[]): Map<DayKey, number> {
  const m = new Map<DayKey, number>();
  for (const e of entries) {
    if (!isLive(e) || !(e.grams > 0)) continue;
    m.set(e.day, (m.get(e.day) ?? 0) + e.grams);
  }
  return m;
}

/** Total grams on one day. */
export function dayProtein(entries: readonly ProteinEntry[], day: DayKey): number {
  return entries.reduce((a, e) => (isLive(e) && e.day === day && e.grams > 0 ? a + e.grams : a), 0);
}

/** The target in force at `asOf`, using the bodyweight at that time. */
export function currentProteinTargetG(
  data: Pick<UserData, "profile" | "preferences" | "bodyMetrics" | "workouts">,
  asOf: Timestamp,
): number {
  return proteinTargetG(data.profile, data.preferences, currentBodyMassKg(data, asOf));
}
