import type { Metadata } from "next";
import { Suspense } from "react";
import { BrowserOnly } from "@/components/progress/browser-only";
import { ProgressOverview } from "@/components/progress/progress-overview";
import { ScreenSkeleton } from "@/components/progress/screen-skeleton";

export const metadata: Metadata = { title: "Progress" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <BrowserOnly>
        <ProgressOverview />
      </BrowserOnly>
    </Suspense>
  );
}
