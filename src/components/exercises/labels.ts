import { MUSCLE_GROUP_BY_ID, type Equipment, type ExerciseDefinition, type MovementPattern, type MuscleGroup, type TrackingMode } from "@/domain";

export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  barbell: "Barbell",
  dumbbell: "Dumbbell",
  kettlebell: "Kettlebell",
  cable: "Cable",
  machine: "Machine",
  bodyweight: "Bodyweight",
  bands: "Bands",
  pull_up_bar: "Pull-up bar",
  bench: "Bench",
  rack: "Rack",
  trap_bar: "Trap bar",
  medicine_ball: "Medicine ball",
  rower: "Rower",
  bike: "Bike",
  ski_erg: "Ski erg",
  sled: "Sled",
};

export const PATTERN_LABEL: Record<MovementPattern, string> = {
  push: "Push",
  pull: "Pull",
  hinge: "Hinge",
  squat: "Squat",
  lunge: "Lunge",
  carry: "Carry",
  core: "Core",
  power: "Power",
  isolation: "Isolation",
  cardio: "Cardio",
};

export const TRACKING_LABEL: Record<TrackingMode, string> = {
  weight_reps: "Weight × reps",
  bodyweight_reps: "Bodyweight reps",
  duration: "Timed hold",
  carry: "Carry (load × distance)",
};

export function muscleLabel(m: MuscleGroup): string {
  return MUSCLE_GROUP_BY_ID.get(m)?.label ?? m;
}

/** Equipment that names the exercise's setup; bench/rack are supporting kit. */
const SUPPORTING: readonly Equipment[] = ["bench", "rack"];

/** "Barbell", "Dumbbell + bench" → the main implement, or "Bodyweight". */
export function equipmentSummary(def: Pick<ExerciseDefinition, "equipment">): string {
  const main = def.equipment.filter((e) => !SUPPORTING.includes(e));
  const list = main.length > 0 ? main : def.equipment;
  if (list.length === 0) return "Bodyweight";
  return list.map((e) => EQUIPMENT_LABEL[e]).join(" · ");
}

/** "Chest · Barbell" for list rows. */
export function exerciseMeta(def: Pick<ExerciseDefinition, "primaryMuscles" | "equipment">): string {
  const muscle = def.primaryMuscles[0] ? muscleLabel(def.primaryMuscles[0]) : null;
  return [muscle, equipmentSummary(def)].filter(Boolean).join(" · ");
}
