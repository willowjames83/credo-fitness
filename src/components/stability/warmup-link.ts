"use client";

/**
 * Warm-up ↔ workout link, for the workout screen's owner and for the stability player.
 *
 * When a workout becomes active, call `linkRecentWarmup(workout)`: if a warm-up finished within
 * the last 45 minutes (and is not linked yet), the workout gets `warmupDone: true` and the warm-up
 * session gets `workoutId`. The stability player does the reverse itself: finishing a warm-up
 * while a workout is already active links them straight away (`linkWarmupToActiveWorkout`).
 */
import { list, update } from "@/data/repo";
import { linkableWarmup } from "@/domain/stability/session-warmup";
import type { Id, Timestamp } from "@/domain/types";

export async function linkRecentWarmup(workout: {
  id: Id;
  startedAt: Timestamp;
}): Promise<boolean> {
  const sessions = await list("mobilitySessions");
  const warmup = linkableWarmup(sessions, workout.startedAt);
  if (!warmup) return false;
  await update("mobilitySessions", warmup.id, { workoutId: workout.id });
  await update("workouts", workout.id, { warmupDone: true });
  return true;
}

/** Links a just-finished warm-up session to the active workout, if there is one. */
export async function linkWarmupToActiveWorkout(mobilitySessionId: Id): Promise<Id | null> {
  const workouts = await list("workouts");
  const active = workouts
    .filter((w) => w.status === "active")
    .sort((a, b) => b.startedAt - a.startedAt)[0];
  if (!active) return null;
  await update("workouts", active.id, { warmupDone: true });
  await update("mobilitySessions", mobilitySessionId, { workoutId: active.id });
  return active.id;
}
