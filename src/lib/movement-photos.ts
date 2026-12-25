/**
 * Credo's movement photos (made as one set: see scripts/photos/README.md) and which exercise each
 * one shows. An exercise is listed only when the photo shows that movement with that equipment, so
 * the picture is always right; everything else gets its muscle tile (`ExerciseThumb`).
 *
 * The files are imported, not in `public/`, so they are served from `/_next/static` and the service
 * worker keeps them for offline sessions.
 */
import type { StaticImageData } from "next/image";
import { getExercise, type CustomExercise, type WorkoutExercise } from "@/domain";
import backSquat from "@/assets/photos/back-squat.webp";
import backSquatThumb from "@/assets/photos/back-squat-thumb.webp";
import barbellRow from "@/assets/photos/barbell-row.webp";
import barbellRowThumb from "@/assets/photos/barbell-row-thumb.webp";
import benchPress from "@/assets/photos/bench-press.webp";
import benchPressThumb from "@/assets/photos/bench-press-thumb.webp";
import boxJump from "@/assets/photos/box-jump.webp";
import boxJumpThumb from "@/assets/photos/box-jump-thumb.webp";
import cableRow from "@/assets/photos/cable-row.webp";
import cableRowThumb from "@/assets/photos/cable-row-thumb.webp";
import calfRaise from "@/assets/photos/calf-raise.webp";
import calfRaiseThumb from "@/assets/photos/calf-raise-thumb.webp";
import curl from "@/assets/photos/curl.webp";
import curlThumb from "@/assets/photos/curl-thumb.webp";
import deadBug from "@/assets/photos/dead-bug.webp";
import deadBugThumb from "@/assets/photos/dead-bug-thumb.webp";
import deadlift from "@/assets/photos/deadlift.webp";
import deadliftThumb from "@/assets/photos/deadlift-thumb.webp";
import dumbbellRow from "@/assets/photos/dumbbell-row.webp";
import dumbbellRowThumb from "@/assets/photos/dumbbell-row-thumb.webp";
import farmerCarry from "@/assets/photos/farmer-carry.webp";
import farmerCarryThumb from "@/assets/photos/farmer-carry-thumb.webp";
import gobletSquat from "@/assets/photos/goblet-squat.webp";
import gobletSquatThumb from "@/assets/photos/goblet-squat-thumb.webp";
import inclinePress from "@/assets/photos/incline-press.webp";
import inclinePressThumb from "@/assets/photos/incline-press-thumb.webp";
import kettlebellSwing from "@/assets/photos/kettlebell-swing.webp";
import kettlebellSwingThumb from "@/assets/photos/kettlebell-swing-thumb.webp";
import latPulldown from "@/assets/photos/lat-pulldown.webp";
import latPulldownThumb from "@/assets/photos/lat-pulldown-thumb.webp";
import lateralRaise from "@/assets/photos/lateral-raise.webp";
import lateralRaiseThumb from "@/assets/photos/lateral-raise-thumb.webp";
import legPress from "@/assets/photos/leg-press.webp";
import legPressThumb from "@/assets/photos/leg-press-thumb.webp";
import lunge from "@/assets/photos/lunge.webp";
import lungeThumb from "@/assets/photos/lunge-thumb.webp";
import overheadPress from "@/assets/photos/overhead-press.webp";
import overheadPressThumb from "@/assets/photos/overhead-press-thumb.webp";
import plank from "@/assets/photos/plank.webp";
import plankThumb from "@/assets/photos/plank-thumb.webp";
import pullUp from "@/assets/photos/pull-up.webp";
import pullUpThumb from "@/assets/photos/pull-up-thumb.webp";
import pushUp from "@/assets/photos/push-up.webp";
import pushUpThumb from "@/assets/photos/push-up-thumb.webp";
import pushdown from "@/assets/photos/pushdown.webp";
import pushdownThumb from "@/assets/photos/pushdown-thumb.webp";
import romanianDeadlift from "@/assets/photos/romanian-deadlift.webp";
import romanianDeadliftThumb from "@/assets/photos/romanian-deadlift-thumb.webp";
import rowing from "@/assets/photos/rowing.webp";
import rowingThumb from "@/assets/photos/rowing-thumb.webp";
import shoulderPress from "@/assets/photos/shoulder-press.webp";
import shoulderPressThumb from "@/assets/photos/shoulder-press-thumb.webp";
import sidePlank from "@/assets/photos/side-plank.webp";
import sidePlankThumb from "@/assets/photos/side-plank-thumb.webp";
import splitSquat from "@/assets/photos/split-squat.webp";
import splitSquatThumb from "@/assets/photos/split-squat-thumb.webp";
import stepUp from "@/assets/photos/step-up.webp";
import stepUpThumb from "@/assets/photos/step-up-thumb.webp";
import trapBarDeadlift from "@/assets/photos/trap-bar-deadlift.webp";
import trapBarDeadliftThumb from "@/assets/photos/trap-bar-deadlift-thumb.webp";

export interface MovementPhoto {
  /** 4:5, 900 x 1125. */
  src: StaticImageData;
  /** Square crop on the movement, 144 x 144. */
  thumb: StaticImageData;
  alt: string;
  /** Vertical `object-position` (%) that keeps the movement in view when the photo is cropped. */
  focusY: number;
}

export const PHOTOS = {
  "back-squat": { src: backSquat, thumb: backSquatThumb, alt: "A woman at the bottom of a back squat, barbell across her upper back", focusY: 30 },
  "barbell-row": { src: barbellRow, thumb: barbellRowThumb, alt: "A man hinged forward, rowing a barbell to his waist", focusY: 35 },
  "bench-press": { src: benchPress, thumb: benchPressThumb, alt: "A man on a flat bench lowering a barbell to his chest", focusY: 45 },
  "box-jump": { src: boxJump, thumb: boxJumpThumb, alt: "A woman landing in a quarter squat on a wooden box", focusY: 15 },
  "cable-row": { src: cableRow, thumb: cableRowThumb, alt: "A woman seated upright, pulling a cable handle to her waist", focusY: 25 },
  "calf-raise": { src: calfRaise, thumb: calfRaiseThumb, alt: "A man standing tall on his toes with a dumbbell in each hand", focusY: 100 },
  curl: { src: curl, thumb: curlThumb, alt: "A man curling two dumbbells, elbows by his sides", focusY: 0 },
  "dead-bug": { src: deadBug, thumb: deadBugThumb, alt: "A woman on her back, one arm overhead and one leg extended low", focusY: 65 },
  deadlift: { src: deadlift, thumb: deadliftThumb, alt: "A man lifting a loaded barbell from the floor, back flat", focusY: 30 },
  "dumbbell-row": { src: dumbbellRow, thumb: dumbbellRowThumb, alt: "A woman with one hand and knee on a bench, rowing a dumbbell to her hip", focusY: 20 },
  "farmer-carry": { src: farmerCarry, thumb: farmerCarryThumb, alt: "A man walking tall with a heavy dumbbell in each hand", focusY: 5 },
  "goblet-squat": { src: gobletSquat, thumb: gobletSquatThumb, alt: "A woman at the bottom of a squat, holding a dumbbell at her chest", focusY: 25 },
  "incline-press": { src: inclinePress, thumb: inclinePressThumb, alt: "A man on an incline bench pressing two dumbbells", focusY: 45 },
  "kettlebell-swing": { src: kettlebellSwing, thumb: kettlebellSwingThumb, alt: "A woman at the top of a kettlebell swing, arms level, hips locked out", focusY: 5 },
  "lat-pulldown": { src: latPulldown, thumb: latPulldownThumb, alt: "A man seated, pulling a wide bar down to his upper chest", focusY: 20 },
  "lateral-raise": { src: lateralRaise, thumb: lateralRaiseThumb, alt: "A woman holding two dumbbells out to the sides at shoulder height", focusY: 5 },
  "leg-press": { src: legPress, thumb: legPressThumb, alt: "A man in a leg press, knees bent, feet on the platform", focusY: 45 },
  lunge: { src: lunge, thumb: lungeThumb, alt: "A woman in a deep lunge with a dumbbell in each hand", focusY: 25 },
  "overhead-press": { src: overheadPress, thumb: overheadPressThumb, alt: "A man standing with a barbell locked out overhead", focusY: 0 },
  plank: { src: plank, thumb: plankThumb, alt: "A woman holding a plank on her forearms, body in one line", focusY: 75 },
  "pull-up": { src: pullUp, thumb: pullUpThumb, alt: "A woman at the top of a pull-up, chin over the bar", focusY: 0 },
  "push-up": { src: pushUp, thumb: pushUpThumb, alt: "A woman lowering into a push-up, body in one line", focusY: 60 },
  pushdown: { src: pushdown, thumb: pushdownThumb, alt: "A man pressing a cable bar down until his arms are straight", focusY: 15 },
  "romanian-deadlift": { src: romanianDeadlift, thumb: romanianDeadliftThumb, alt: "A man hinging at the hips, dumbbells close to his shins", focusY: 10 },
  rowing: { src: rowing, thumb: rowingThumb, alt: "A woman finishing a stroke on a rowing machine", focusY: 25 },
  "shoulder-press": { src: shoulderPress, thumb: shoulderPressThumb, alt: "A man seated, pressing two dumbbells overhead", focusY: 0 },
  "side-plank": { src: sidePlank, thumb: sidePlankThumb, alt: "A man holding a side plank on one forearm", focusY: 70 },
  "split-squat": { src: splitSquat, thumb: splitSquatThumb, alt: "A man in a split squat, back foot raised on a bench, dumbbells at his sides", focusY: 30 },
  "step-up": { src: stepUp, thumb: stepUpThumb, alt: "A woman stepping up onto a wooden box with dumbbells", focusY: 5 },
  "trap-bar-deadlift": { src: trapBarDeadlift, thumb: trapBarDeadliftThumb, alt: "A man starting a trap bar deadlift, hips low, arms straight", focusY: 15 },
} satisfies Record<string, MovementPhoto>;

export type PhotoId = keyof typeof PHOTOS;

/** Exercise id to photo. */
export const EXERCISE_PHOTO: Readonly<Record<string, PhotoId>> = {
  back_squat: "back-squat",
  pause_squat: "back-squat",
  barbell_row: "barbell-row",
  bench_press: "bench-press",
  box_jump: "box-jump",
  cable_row: "cable-row",
  db_calf_raise: "calf-raise",
  db_curl: "curl",
  dead_bug: "dead-bug",
  deadlift: "deadlift",
  db_row: "dumbbell-row",
  farmer_carry: "farmer-carry",
  goblet_squat: "goblet-squat",
  incline_db_press: "incline-press",
  kettlebell_swing: "kettlebell-swing",
  lat_pulldown: "lat-pulldown",
  lateral_raise: "lateral-raise",
  leg_press: "leg-press",
  walking_lunge: "lunge",
  reverse_lunge: "lunge",
  ohp: "overhead-press",
  plank: "plank",
  pullup: "pull-up",
  negative_pullup: "pull-up",
  push_up: "push-up",
  tricep_pushdown: "pushdown",
  db_rdl: "romanian-deadlift",
  seated_db_shoulder_press: "shoulder-press",
  side_plank: "side-plank",
  bulgarian_split_squat: "split-squat",
  step_up: "step-up",
  trap_bar_deadlift: "trap-bar-deadlift",
};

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
