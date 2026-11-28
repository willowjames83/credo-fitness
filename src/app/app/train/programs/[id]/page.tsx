import type { Metadata } from "next";
import { Suspense } from "react";
import { ProgramDetail, ProgramDetailSkeleton } from "@/components/programs/program-detail";

export const metadata: Metadata = { title: "Program" };

/** Saved programs have client-side ids, so the page reads its params behind Suspense. */
export default function Page() {
  return (
    <Suspense fallback={<ProgramDetailSkeleton />}>
      <ProgramDetail />
    </Suspense>
  );
}
