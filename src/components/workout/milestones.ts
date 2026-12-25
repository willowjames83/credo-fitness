import { createLocalStore } from "@/components/cardio/local-store";
import type { Id, Workout } from "@/domain";
import { onFirstWorkoutCompleted } from "./session-events";

/**
 * What this device has already done around the first finished workouts: when a guest was asked to
 * make an account, and the one-time steps after the first finish. In localStorage, not synced:
 * it is about this browser, not the training record.
 */

/** The card is offered after these many finished workouts, and never in between or later. */
export type PromptAt = 1 | 3;

interface ShownPrompt {
  /** The workout whose summary it was on: a reload shows it there again, no other summary does. */
  workoutId: Id;
  dismissed?: boolean;
}

export interface Milestones {
  firstWorkout?: boolean;
  storageAsked?: boolean;
  prompts?: Partial<Record<PromptAt, ShownPrompt>>;
}

export const milestones = createLocalStore<Milestones>(
  "credo.milestones",
  (v): v is Milestones => typeof v === "object" && v !== null && !Array.isArray(v),
);

/** Finished workouts, counting `just` even when the snapshot predates it. */
export function finishedCount(workouts: Workout[], just: Workout): number {
  return workouts.filter((w) => w.id !== just.id && w.status === "completed").length + 1;
}

/** Which card, if any, belongs on the summary of `workoutId`. */
export function promptFor(finished: number, workoutId: Id, seen: Milestones | null): PromptAt | null {
  if (finished !== 1 && finished !== 3) return null;
  const shown = seen?.prompts?.[finished];
  if (shown && (shown.dismissed || shown.workoutId !== workoutId)) return null;
  return finished;
}

function savePrompt(at: PromptAt, prompt: ShownPrompt): void {
  const seen = milestones.get();
  milestones.set({ ...seen, prompts: { ...seen?.prompts, [at]: prompt } });
}

/** Remember that a card was shown. False when it already was (a reload). */
export function markPromptShown(at: PromptAt, workoutId: Id): boolean {
  if (milestones.get()?.prompts?.[at]) return false;
  savePrompt(at, { workoutId });
  return true;
}

export function dismissPrompt(at: PromptAt, workoutId: Id): void {
  savePrompt(at, { workoutId, dismissed: true });
}

/** Call at the moment a workout is finished, with the count including it. */
export function workoutFinished(finished: number): void {
  const seen = milestones.get();
  milestones.set({ ...seen, firstWorkout: true, storageAsked: true });
  if (finished === 1 && !seen?.firstWorkout) onFirstWorkoutCompleted();
  if (!seen?.storageAsked) void keepStorage();
}

/**
 * Ask the browser not to evict this site's data when space runs low. The answer changes nothing
 * here, so it is not shown; browsers without the API, and refusals, are ignored.
 */
async function keepStorage(): Promise<void> {
  try {
    if (await navigator.storage?.persisted?.()) return;
    await navigator.storage?.persist?.();
  } catch {
    // Not allowed in this context.
  }
}
