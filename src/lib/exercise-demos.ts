/**
 * The 3D demos (scripts/demos/README.md) and which exercise each one shows. As with the photos, an
 * exercise is listed only when the demo is that movement with that equipment.
 */
import { DEMO_DATA, EXERCISE_DEMO, type ExerciseDemo } from "./exercise-demos.generated";

export { DEMO_DATA, EXERCISE_DEMO, type ExerciseDemo };

/** The demo of this exercise, or null when there is none. */
export function exerciseDemo(exerciseId: string): ExerciseDemo | null {
  return Object.hasOwn(EXERCISE_DEMO, exerciseId) ? (EXERCISE_DEMO[exerciseId] ?? null) : null;
}
