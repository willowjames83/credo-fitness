import type { Metadata } from "next";
import { BrowserOnly } from "@/components/app/browser-only";
import { LiftsScreen } from "@/components/progress/lifts-screen";
import { ScreenSkeleton } from "@/components/progress/screen-skeleton";

export const metadata: Metadata = { title: "Lifts" };

export default function Page() {
  return (
    <BrowserOnly fallback={<ScreenSkeleton variant="list" />}>
      <LiftsScreen />
    </BrowserOnly>
  );
}
