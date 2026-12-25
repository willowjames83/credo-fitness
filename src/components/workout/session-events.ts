import { countOnce } from "@/lib/growth";

/**
 * The workout summary's usage counts (docs/GROWTH.md): the step only, never what was logged. Each
 * call site already makes sure it runs once per device for what it reports.
 */

/** The account card appeared after the 1st or 3rd finished workout. */
export function onAccountPromptShown(): void {
  countOnce("account_prompt_shown");
}

/** Someone tapped "Create a free account" on the card (they may still leave the form). */
export function onAccountPromptAccepted(): void {
  countOnce("account_prompt_accepted");
}

/** The first workout on this device was finished, signed in or not. */
export function onFirstWorkoutCompleted(): void {
  countOnce("first_workout_completed");
}
