import type { Metadata } from "next";
import { BrowserOnly } from "@/components/app/browser-only";
import { ScreenSkeleton } from "@/components/progress/screen-skeleton";
import { VolumeScreen } from "@/components/volume/volume-screen";

export const metadata: Metadata = { title: "Volume" };

export default function Page() {
  return (
    <BrowserOnly fallback={<ScreenSkeleton variant="list" />}>
      <VolumeScreen />
    </BrowserOnly>
  );
}
