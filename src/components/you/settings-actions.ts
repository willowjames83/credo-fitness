"use client";

import { create, update, updateProfile } from "@/data/repo";
import { dayKey, type Profile, type UserData } from "@/domain";

/** Patch the profile. (The bodyweight in force always comes from the newest weight entry.) */
export async function patchProfile(
  _data: UserData,
  patch: Partial<Omit<Profile, "id" | "createdAt" | "updatedAt">>,
) {
  return updateProfile(patch);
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
