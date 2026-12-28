import type { Equipment, ExperienceLevel, GymProfile, TrainingGoal } from "@/domain/types";

export const GOAL_LABEL: Record<TrainingGoal, string> = {
  longevity: "Longevity",
  build_muscle: "Build muscle",
  increase_strength: "Get stronger",
  get_lean: "Get lean",
  general_fitness: "General fitness",
  hyrox: "HYROX",
};

/** Goal as it reads inside a sentence ("… of bodyweight for building muscle"). */
export const GOAL_PHRASE: Record<TrainingGoal, string> = {
  longevity: "longevity",
  build_muscle: "building muscle",
  increase_strength: "getting stronger",
  get_lean: "getting lean",
  general_fitness: "general fitness",
  hyrox: "HYROX training",
};

export const EXPERIENCE_LABEL: Record<ExperienceLevel, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

export const EXPERIENCE_HINT: Record<ExperienceLevel, string> = {
  beginner: "New to lifting, or back after a long break",
  intermediate: "A year or more of regular training",
  advanced: "Several years of structured training",
};

export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  barbell: "Barbell",
  dumbbell: "Dumbbells",
  kettlebell: "Kettlebells",
  cable: "Cable machine",
  machine: "Machines",
  bodyweight: "Bodyweight",
  bands: "Bands",
  pull_up_bar: "Pull-up bar",
  bench: "Bench",
  rack: "Squat rack",
  trap_bar: "Trap bar",
  medicine_ball: "Medicine ball",
  rower: "Rower",
  bike: "Bike",
  ski_erg: "Ski erg",
  sled: "Sled",
};

export const LOCATION_LABEL: Record<GymProfile["location"], string> = {
  home: "Home",
  commercial_gym: "Gym",
  outdoor: "Outdoors",
};
