"use client";

import { newId, now, put, remove, updateProgramState } from "@/data/repo";
import {
  ALL_EQUIPMENT,
  exercisePreferences,
  generateProgram,
  getProgramTemplate,
  instantiateProgram,
  isLive,
  type Equipment,
  type Program,
  type ProgramTemplate,
  type UserData,
} from "@/domain";

export const SOURCE_LABEL: Record<Program["source"], string> = {
  adaptive: "Adaptive",
  ai: "AI",
  custom: "Custom",
  library: "Library",
};

export const GOAL_LABEL: Record<Program["goal"], string> = {
  longevity: "Longevity",
  build_muscle: "Build muscle",
  increase_strength: "Strength",
  get_lean: "Get lean",
  general_fitness: "General fitness",
  hyrox: "HYROX",
};

export const LEVEL_LABEL: Record<Program["difficulty"], string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

export function activeProgramOf(data: Pick<UserData, "programs" | "programState">): Program | null {
  const id = data.programState?.activeProgramId;
  return data.programs.find((p) => p.id === id && isLive(p)) ?? null;
}

/** Make a program the active one and start it from week 1, day 1. */
export async function activateProgram(program: Program): Promise<void> {
  await updateProgramState({ activeProgramId: program.id, startedAt: now(), week: 1, nextDayIndex: 0 });
}

/** Copy a library template into the user's programs. */
export async function copyTemplate(template: ProgramTemplate): Promise<Program> {
  return put("programs", instantiateProgram(template, now(), { id: newId() }));
}

export async function duplicateProgram(program: Program): Promise<Program> {
  const id = newId();
  const t = now();
  return put("programs", {
    ...program,
    id,
    createdAt: t,
    updatedAt: t,
    deletedAt: null,
    name: `${program.name} (copy)`,
    source: program.source === "adaptive" ? "custom" : program.source,
    days: program.days.map((d, i) => ({ ...d, id: `${id}:d${i + 1}`, exercises: d.exercises.map((e) => ({ ...e })) })),
  });
}

/** Soft delete; if it was active, there is no active program afterwards. */
export async function deleteProgram(program: Program, data: Pick<UserData, "programState">): Promise<void> {
  await remove("programs", program.id);
  if (data.programState?.activeProgramId === program.id) await updateProgramState({ activeProgramId: null, startedAt: null, week: 1, nextDayIndex: 0 });
}

export function gymEquipment(data: Pick<UserData, "gymProfiles" | "preferences">): readonly Equipment[] {
  const gym = data.gymProfiles.find((g) => g.id === data.preferences?.activeGymProfileId && isLive(g));
  return gym?.equipment ?? ALL_EQUIPMENT;
}

/** True when favourites, avoids or preferences changed after an adaptive plan was generated. */
export function isPlanStale(program: Program, data: Pick<UserData, "exerciseSettings" | "preferences">): boolean {
  if (program.source !== "adaptive") return false;
  const changed = Math.max(data.preferences?.updatedAt ?? 0, ...data.exerciseSettings.map((s) => s.updatedAt));
  return changed > program.updatedAt;
}

/** Regenerate an adaptive plan in place (same id, so the schedule position is kept). */
export function regenerate(program: Program, data: UserData): Program | null {
  if (!data.profile || !data.preferences) return null;
  const t = now();
  const next = generateProgram(data.profile, { ...data.preferences, updatedAt: t }, gymEquipment(data), {
    now: t,
    id: program.id,
    exercisePrefs: exercisePreferences(data, t),
  });
  return { ...next, createdAt: program.createdAt };
}

export async function refreshPlan(program: Program, data: UserData): Promise<Program | null> {
  const next = regenerate(program, data);
  if (!next) return null;
  const saved = await put("programs", next);
  const state = data.programState;
  if (state?.activeProgramId === program.id && state.nextDayIndex >= saved.days.length) await updateProgramState({ nextDayIndex: 0 });
  return saved;
}

/** Resolve a route id: a saved program, else a library template. */
export function resolveProgram(id: string, data: Pick<UserData, "programs">): { program: Program; template: ProgramTemplate | null } | null {
  const saved = data.programs.find((p) => p.id === id && isLive(p));
  if (saved) return { program: saved, template: null };
  const template = getProgramTemplate(id);
  if (!template) return null;
  return { program: instantiateProgram(template, 0, { id: template.id }), template };
}
