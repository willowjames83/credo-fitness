import type {
  Equipment,
  ExerciseDefinition,
  ExperienceLevel,
  MovementPattern,
  MuscleGroup,
  TrackingMode,
} from "../../types";

/**
 * Compact authoring shape for catalogue entries. Rep targets follow the tracking mode:
 * `weight_reps` / `bodyweight_reps` → reps, `duration` → seconds, `carry` → metres.
 */
export interface ExerciseSpec {
  id: string;
  name: string;
  aliases?: string[];
  primary: MuscleGroup[];
  secondary?: MuscleGroup[];
  equipment: Equipment[];
  pattern: MovementPattern;
  compound?: boolean;
  staple?: boolean;
  difficulty?: ExperienceLevel;
  tracking?: TrackingMode;
  perSide?: boolean;
  /** bodyweightMultiplier */
  bw?: number;
  /** incrementKg; defaults by equipment. */
  inc?: number;
  sets?: number;
  reps: [number, number];
  rest?: number;
  cues: string[];
  mistakes: string[];
  video?: string;
  tags?: ExerciseDefinition["tags"];
}

function defaultIncrement(equipment: Equipment[], tracking: TrackingMode): number {
  if (equipment.includes("barbell") || equipment.includes("trap_bar")) return 2.5;
  if (equipment.includes("machine")) return 5;
  if (equipment.includes("kettlebell")) return 4;
  if (equipment.includes("dumbbell")) return 2;
  if (equipment.includes("cable")) return 2.5;
  if (equipment.includes("medicine_ball")) return 2;
  // Bodyweight work that can take a belt, vest or plate.
  if (tracking === "bodyweight_reps") return 2.5;
  return 0;
}

export function ex(s: ExerciseSpec): ExerciseDefinition {
  const tracking = s.tracking ?? "weight_reps";
  const compound = s.compound ?? false;
  const def: ExerciseDefinition = {
    id: s.id,
    name: s.name,
    primaryMuscles: s.primary,
    secondaryMuscles: s.secondary ?? [],
    equipment: s.equipment,
    pattern: s.pattern,
    compound,
    difficulty: s.difficulty ?? "beginner",
    tracking,
    perSide: s.perSide ?? false,
    bodyweightMultiplier: s.bw ?? 0,
    incrementKg: s.inc ?? defaultIncrement(s.equipment, tracking),
    defaults: {
      sets: s.sets ?? 3,
      repMin: s.reps[0],
      repMax: s.reps[1],
      restS: s.rest ?? (compound ? 120 : 60),
    },
    cues: s.cues,
    mistakes: s.mistakes,
  };
  if (s.aliases) def.aliases = s.aliases;
  if (s.staple) def.staple = true;
  if (s.video) def.videoUrl = s.video;
  if (s.tags && s.tags.length > 0) def.tags = s.tags;
  return def;
}
