import type { Metadata } from "next";
import { Suspense } from "react";
import { BodyScreen } from "@/components/progress/body-screen";
import { BrowserOnly } from "@/components/progress/browser-only";
import { ScreenSkeleton } from "@/components/progress/screen-skeleton";

export const metadata: Metadata = { title: "Body" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <BrowserOnly>
        <BodyScreen />
      </BrowserOnly>
    </Suspense>
  );
}
