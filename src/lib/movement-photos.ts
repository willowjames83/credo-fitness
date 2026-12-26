/**
 * Credo's movement photos (made as one set: see scripts/photos/README.md) and which exercise each
 * one shows. An exercise is listed only when the photo shows that movement with that equipment, so
 * the picture is always right; everything else gets its muscle tile (`ExerciseThumb`).
 *
 * The files are imported, not in `public/`, so they are served from `/_next/static` and the service
 * worker keeps them for offline sessions.
 */
import { completedWorkingSets, getExercise, type CustomExercise, type Program, type Workout, type WorkoutExercise } from "@/domain";
import { EXERCISE_PHOTO, PHOTOS, type MovementPhoto } from "./movement-photos.generated";

export { EXERCISE_PHOTO, PHOTOS, type MovementPhoto };
export type { PhotoId } from "./movement-photos.generated";

/** The photo that shows this exercise, or null when there is none. */
export function exercisePhoto(exerciseId: string): MovementPhoto | null {
  const id = Object.hasOwn(EXERCISE_PHOTO, exerciseId) ? EXERCISE_PHOTO[exerciseId] : undefined;
  return id ? PHOTOS[id] : null;
}

/** The photo that stands for a session: its first main (compound) lift that has one, else any lift that has. */
export function sessionPhoto(
  exercises: readonly Pick<WorkoutExercise, "exerciseId">[],
  custom?: CustomExercise[],
): MovementPhoto | null {
  const withPhoto = exercises.filter((e) => exercisePhoto(e.exerciseId));
  const lead = withPhoto.find((e) => getExercise(e.exerciseId, custom)?.compound) ?? withPhoto[0];
  return lead ? exercisePhoto(lead.exerciseId) : null;
}

/** The photo that stands for a program: its first day's lead lift, else the next day's that has one. */
export function programPhoto(
  program: { days: readonly { exercises: readonly Pick<Program["days"][number]["exercises"][number], "exerciseId">[] }[] },
  custom?: CustomExercise[],
): MovementPhoto | null {
  for (const day of program.days) {
    const photo = sessionPhoto(day.exercises, custom);
    if (photo) return photo;
  }
  return null;
}

/** The photo that stands for a finished workout: the main lift that was actually done. */
export function workoutPhoto(workout: Pick<Workout, "exercises">, custom?: CustomExercise[]): MovementPhoto | null {
  return sessionPhoto(
    workout.exercises.filter((e) => !e.skipped && completedWorkingSets(e).length > 0),
    custom,
  );
}
