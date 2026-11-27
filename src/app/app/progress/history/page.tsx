import type { Metadata } from "next";
import { Suspense } from "react";
import { BrowserOnly } from "@/components/progress/browser-only";
import { HistoryScreen } from "@/components/progress/history-screen";
import { ScreenSkeleton } from "@/components/progress/screen-skeleton";

export const metadata: Metadata = { title: "History" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton variant="list" />}>
      <BrowserOnly>
        <HistoryScreen />
      </BrowserOnly>
    </Suspense>
  );
}
