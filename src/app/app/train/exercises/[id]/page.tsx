import type { Metadata } from "next";
import { Suspense } from "react";
import { DetailSkeleton, ExerciseDetail } from "@/components/exercises/exercise-detail";

export const metadata: Metadata = { title: "Exercise" };

/** The id is read on the client (built-in slugs and custom UUIDs), so the page streams behind Suspense. */
export default function Page() {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <ExerciseDetail />
    </Suspense>
  );
}
