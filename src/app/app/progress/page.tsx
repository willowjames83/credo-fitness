import type { Metadata } from "next";
import { BrowserOnly } from "@/components/app/browser-only";
import { ProgressOverview } from "@/components/progress/progress-overview";
import { ScreenSkeleton } from "@/components/progress/screen-skeleton";

export const metadata: Metadata = { title: "Progress" };

export default function Page() {
  return (
    <BrowserOnly fallback={<ScreenSkeleton />}>
      <ProgressOverview />
    </BrowserOnly>
  );
}
