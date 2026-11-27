import type { Metadata } from "next";
import { Suspense } from "react";
import { BrowserOnly } from "@/components/progress/browser-only";
import { ScreenSkeleton } from "@/components/progress/screen-skeleton";
import { TodayScreen } from "@/components/today/today-screen";

export const metadata: Metadata = { title: "Today" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton variant="today" />}>
      <BrowserOnly>
        <TodayScreen />
      </BrowserOnly>
    </Suspense>
  );
}
