/**
 * The Credo Ten plus three supplementary longevity markers. Values are stored in the
 * definition's canonical unit (see `BenchmarkDefinition.unit`).
 */
import type { BenchmarkDefinition, BenchmarkId } from "../types";

export const BENCHMARKS: readonly BenchmarkDefinition[] = [
  {
    id: "hex_bar_deadlift",
    name: "Hex Bar Deadlift",
    pillar: "strength",
    unit: "kg",
    lowerIsBetter: false,
    relativeToBodyweight: true,
    inCredoTen: true,
    linkedExerciseId: "trap_bar_deadlift",
    howToTest: [
      "Warm up with 2–3 progressively heavier sets of 3–5 reps.",
      "Choose a load you can lift for 1–5 clean reps with a flat back.",
      "Stand centred in the bar, grip the handles, and push the floor away to full lockout.",
      "Log the load and the reps; Credo estimates your 1RM (Epley). Stop the set when form slows or breaks.",
    ],
  },
  {
    id: "back_squat",
    name: "Back Squat",
    pillar: "strength",
    unit: "kg",
    lowerIsBetter: false,
    relativeToBodyweight: true,
    inCredoTen: true,
    linkedExerciseId: "back_squat",
    howToTest: [
      "Squat in a rack with safety arms set just below your bottom position.",
      "Warm up with 2–3 progressively heavier sets of 3–5 reps.",
      "Pick a load you can squat to at least parallel for 1–5 reps.",
      "Log the load and reps; Credo estimates your 1RM. Only count reps that reach depth.",
    ],
  },
  {
    id: "bench_press",
    name: "Bench Press",
    pillar: "strength",
    unit: "kg",
    lowerIsBetter: false,
    relativeToBodyweight: true,
    inCredoTen: true,
    linkedExerciseId: "bench_press",
    howToTest: [
      "Bench with a spotter or with safety arms set at chest height.",
      "Warm up with 2–3 progressively heavier sets of 3–5 reps.",
      "Pick a load you can press for 1–5 reps, touching the chest each rep without bouncing.",
      "Log the load and reps; Credo estimates your 1RM.",
    ],
  },
  {
    id: "pull_ups",
    name: "Pull-Ups",
    pillar: "strength",
    unit: "reps",
    lowerIsBetter: false,
    relativeToBodyweight: false,
    inCredoTen: true,
    linkedExerciseId: "pullup",
    howToTest: [
      "Hang from a bar with an overhand grip slightly wider than your shoulders.",
      "Start each rep from straight arms and pull until your chin clears the bar.",
      "No kipping or swinging; pause briefly at the bottom if you start to swing.",
      "Log the maximum number of strict reps in one set.",
    ],
  },
  {
    id: "push_ups",
    name: "Push-Ups",
    pillar: "strength",
    unit: "reps",
    lowerIsBetter: false,
    relativeToBodyweight: false,
    inCredoTen: true,
    linkedExerciseId: "push_up",
    howToTest: [
      "Start in a high plank with hands under the shoulders and the body in a straight line.",
      "Lower until your chest is a fist's height from the floor, then press to straight arms.",
      "Keep going without resting on the floor; stop when you can no longer keep the body straight.",
      "Log the number of full-range reps (standard push-ups for everyone, so results compare over time).",
    ],
  },
  {
    id: "dead_hang",
    name: "Dead Hang",
    pillar: "stability",
    unit: "seconds",
    lowerIsBetter: false,
    relativeToBodyweight: false,
    inCredoTen: true,
    linkedExerciseId: "dead_hang",
    howToTest: [
      "Grip a pull-up bar with an overhand, shoulder-width grip and hang with straight arms.",
      "Keep the shoulders gently engaged and the feet off the floor.",
      "Start the timer when your feet leave the ground; stop it when you let go.",
      "Log the time in seconds. Chalk is fine; straps are not.",
    ],
  },
  {
    id: "farmer_carry",
    name: "Farmer Carry",
    pillar: "stability",
    unit: "kg",
    lowerIsBetter: false,
    relativeToBodyweight: true,
    inCredoTen: true,
    linkedExerciseId: "farmer_carry",
    howToTest: [
      "Mark out 40 m (or 2 × 20 m with one turn).",
      "Pick up a dumbbell or kettlebell in each hand with a flat-back deadlift.",
      "Walk the full distance tall and unbroken, without setting the weights down.",
      "Log the load in ONE hand. Increase the load next time until you cannot finish 40 m.",
    ],
  },
  {
    id: "plank",
    name: "Plank Hold",
    pillar: "stability",
    unit: "seconds",
    lowerIsBetter: false,
    relativeToBodyweight: false,
    inCredoTen: true,
    linkedExerciseId: "plank",
    howToTest: [
      "Forearms under shoulders, legs straight, body in a straight line from head to heels.",
      "Start the timer once you are in position.",
      "Stop when the hips sag or pike, or a knee touches the floor.",
      "Log the time in seconds.",
    ],
  },
  {
    id: "row_1000m",
    name: "1000 m Row",
    pillar: "cardio",
    unit: "seconds",
    lowerIsBetter: true,
    relativeToBodyweight: false,
    inCredoTen: true,
    howToTest: [
      "Use a rowing ergometer at damper 4–6. Warm up for 5–10 minutes with a few short pushes.",
      "Row 1000 m as fast as you can sustain, settling into a strong, even pace after the first 10 strokes.",
      "Drive with the legs first, then swing the body, then pull with the arms.",
      "Log the total time in seconds (e.g. 3:55 = 235 s).",
    ],
  },
  {
    id: "norwegian_4x4",
    name: "Norwegian 4×4",
    pillar: "cardio",
    unit: "watts",
    lowerIsBetter: false,
    relativeToBodyweight: true,
    inCredoTen: true,
    howToTest: [
      "Use a bike or rower that shows power. Warm up for 10 minutes at an easy pace.",
      "Do 4 intervals of 4 minutes at a hard but sustainable effort (85–95% of max heart rate).",
      "Recover for 3 minutes between intervals at an easy pace.",
      "Log the average power in watts across the four work intervals. Credo compares it per kg of bodyweight.",
    ],
  },
  {
    id: "vo2max",
    name: "VO₂ Max",
    pillar: "cardio",
    unit: "ml_kg_min",
    lowerIsBetter: false,
    relativeToBodyweight: false,
    inCredoTen: false,
    howToTest: [
      "Best: a lab test (graded treadmill or bike test with gas analysis).",
      "Good: a recent watch estimate from outdoor runs or walks with GPS and heart rate.",
      "Field option: the Cooper test — run as far as you can in 12 minutes and enter the distance; Credo estimates VO₂ max.",
      "Log the value in ml/kg/min.",
    ],
  },
  {
    id: "single_leg_balance",
    name: "Single-Leg Balance",
    pillar: "stability",
    unit: "seconds",
    lowerIsBetter: false,
    relativeToBodyweight: false,
    inCredoTen: false,
    howToTest: [
      "Stand barefoot near a wall, arms crossed over the chest, eyes open and looking ahead.",
      "Lift one foot so it does not touch the standing leg and start the timer.",
      "Stop when the lifted foot touches down, the arms uncross or the standing foot moves. Cap at 60 seconds.",
      "Take the better of two tries on each leg and log the weaker leg's time.",
    ],
  },
  {
    id: "wall_sit",
    name: "Wall Sit",
    pillar: "strength",
    unit: "seconds",
    lowerIsBetter: false,
    relativeToBodyweight: false,
    inCredoTen: false,
    linkedExerciseId: "wall_sit",
    howToTest: [
      "Stand with your back flat against a wall and walk the feet forward.",
      "Slide down until the thighs are parallel to the floor and the knees are at 90 degrees.",
      "Keep the hands off the legs. Start the timer once in position.",
      "Stop when you stand up or slide below parallel. Log the time in seconds.",
    ],
  },
];

export const BENCHMARK_BY_ID: ReadonlyMap<BenchmarkId, BenchmarkDefinition> = new Map(BENCHMARKS.map((b) => [b.id, b]));

export function getBenchmark(id: BenchmarkId): BenchmarkDefinition {
  const b = BENCHMARK_BY_ID.get(id);
  if (!b) throw new Error(`Unknown benchmark ${id}`);
  return b;
}

/** The headline ten, in display order. */
export const CREDO_TEN: readonly BenchmarkDefinition[] = BENCHMARKS.filter((b) => b.inCredoTen);

/** Benchmarks whose result is an estimated 1RM for a linked lift (treated like a logged set). */
export const LIFT_BENCHMARK_IDS: readonly BenchmarkId[] = ["hex_bar_deadlift", "back_squat", "bench_press"];

/** Benchmark ids whose result is an e1RM for the given exercise. */
export function liftBenchmarksFor(exerciseId: string): BenchmarkId[] {
  return LIFT_BENCHMARK_IDS.filter((id) => BENCHMARK_BY_ID.get(id)?.linkedExerciseId === exerciseId);
}
