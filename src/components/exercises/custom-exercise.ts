import type { Equipment, ExerciseDefinition, Id, MovementPattern, MuscleGroup, TrackingMode } from "@/domain";

export interface CustomExerciseDraft {
  name: string;
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  equipment: Equipment[];
  pattern: MovementPattern;
  tracking: TrackingMode;
  perSide: boolean;
  /** Done one side at a time (single-arm or single-leg): each set covers both sides. */
  unilateral: boolean;
}

const COMPOUND_PATTERNS: readonly MovementPattern[] = ["push", "pull", "hinge", "squat", "lunge", "carry", "power"];

export function draftFrom(def?: ExerciseDefinition | null): CustomExerciseDraft {
  return {
    name: def?.name ?? "",
    primaryMuscles: def ? [...def.primaryMuscles] : [],
    secondaryMuscles: def ? [...def.secondaryMuscles] : [],
    equipment: def ? [...def.equipment] : [],
    pattern: def?.pattern ?? "isolation",
    tracking: def?.tracking ?? "weight_reps",
    perSide: def?.perSide ?? false,
    unilateral: (def?.tags ?? []).includes("unilateral"),
  };
}

/**
 * A full catalogue-shaped definition from the sheet's few fields, with conservative engine
 * defaults (so loads start light and progress from history like any other exercise).
 */
export function definitionFromDraft(id: Id, d: CustomExerciseDraft, previous?: ExerciseDefinition | null): ExerciseDefinition {
  const compound = COMPOUND_PATTERNS.includes(d.pattern);
  const loaded = d.tracking === "weight_reps" || d.tracking === "carry";
  const equipment: Equipment[] = d.equipment.length > 0 ? d.equipment : ["bodyweight"];
  const barbell = equipment.includes("barbell") || equipment.includes("trap_bar");
  const timed = d.tracking === "duration";
  const carry = d.tracking === "carry";
  return {
    ...(previous ?? {}),
    id,
    name: d.name.trim(),
    aliases: previous?.aliases ?? [],
    primaryMuscles: d.primaryMuscles,
    secondaryMuscles: d.secondaryMuscles.filter((m) => !d.primaryMuscles.includes(m)),
    equipment,
    pattern: d.pattern,
    compound,
    difficulty: "beginner",
    tracking: d.tracking,
    perSide: d.perSide,
    // One side at a time is timed as two sides a set (`sidesPerSet`); other tags are kept.
    tags: [...(previous?.tags ?? []).filter((t) => t !== "unilateral"), ...(d.unilateral ? (["unilateral"] as const) : [])],
    bodyweightMultiplier: loaded ? (carry ? 0.25 : compound ? (d.perSide ? 0.12 : 0.3) : d.perSide ? 0.05 : 0.1) : 0,
    incrementKg: barbell ? 2.5 : d.perSide ? 1 : 2.5,
    defaults: timed
      ? { sets: 3, repMin: 30, repMax: 45, restS: 60 }
      : carry
        ? { sets: 3, repMin: 30, repMax: 40, restS: 90 }
        : { sets: 3, repMin: 8, repMax: 12, restS: compound ? 120 : 75 },
    cues: previous?.cues ?? [],
  };
}

export function draftErrors(d: CustomExerciseDraft): { name?: string; primary?: string } {
  return {
    name: d.name.trim() ? undefined : "Give it a name",
    primary: d.primaryMuscles.length > 0 ? undefined : "Pick at least one muscle",
  };
}
