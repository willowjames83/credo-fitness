import type { Metadata } from "next";
import { Suspense } from "react";
import { BrowserOnly } from "@/components/progress/browser-only";
import { SessionDetail } from "@/components/progress/session-detail";
import { ScreenSkeleton } from "@/components/progress/screen-skeleton";

export const metadata: Metadata = { title: "Session" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton variant="detail" />}>
      <BrowserOnly>
        <SessionDetail />
      </BrowserOnly>
    </Suspense>
  );
}
