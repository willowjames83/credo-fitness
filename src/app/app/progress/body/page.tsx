import type { Metadata } from "next";
import { BodyScreen } from "@/components/progress/body-screen";
import { BrowserOnly } from "@/components/app/browser-only";
import { ScreenSkeleton } from "@/components/progress/screen-skeleton";

export const metadata: Metadata = { title: "Body" };

export default function Page() {
  return (
    <BrowserOnly fallback={<ScreenSkeleton />}>
      <BodyScreen />
    </BrowserOnly>
  );
}
