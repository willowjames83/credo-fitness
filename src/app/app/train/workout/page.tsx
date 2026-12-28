import type { Metadata } from "next";
import { Suspense } from "react";
import { PlannedWorkout, PlannedWorkoutSkeleton } from "@/components/train/planned-workout";

export const metadata: Metadata = { title: "Workout" };

/** The day is a query parameter, not a segment, so the page is static and works offline. */
export default function Page() {
  return (
    <Suspense fallback={<PlannedWorkoutSkeleton />}>
      <PlannedWorkout />
    </Suspense>
  );
}
