"use client";

import { create, update, updateProfile } from "@/data/repo";
import { currentBodyMassKg, dayKey, type Profile, type UserData } from "@/domain";

/**
 * Patch the profile without disturbing the bodyweight. The engine prefers the profile's `massKg`
 * over a body-weight entry whenever the profile was edited more recently, so any profile edit
 * re-states the bodyweight in force (which may come from a newer body-weight entry).
 */
export async function patchProfile(
  data: UserData,
  patch: Partial<Omit<Profile, "id" | "createdAt" | "updatedAt">>,
) {
  const massKg = patch.massKg ?? currentBodyMassKg(data, Date.now());
  return updateProfile({ ...patch, ...(massKg > 0 ? { massKg } : {}) });
}

/** Set today's bodyweight: the profile weight and today's `weight` body metric. */
export async function setBodyweight(data: UserData, massKg: number) {
  const today = dayKey(Date.now());
  const existing = data.bodyMetrics.find(
    (m) => m.kind === "weight" && m.day === today && m.deletedAt == null,
  );
  if (existing) await update("bodyMetrics", existing.id, { value: massKg });
  else await create("bodyMetrics", { day: today, kind: "weight", value: massKg, source: "manual" });
  // Written after the metric so the two agree and the profile is the latest word.
  await updateProfile({ massKg });
}
