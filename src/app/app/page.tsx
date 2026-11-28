import type { Metadata } from "next";
import { BrowserOnly } from "@/components/app/browser-only";
import { ScreenSkeleton } from "@/components/progress/screen-skeleton";
import { TodayScreen } from "@/components/today/today-screen";

export const metadata: Metadata = { title: "Today" };

export default function Page() {
  return (
    <BrowserOnly fallback={<ScreenSkeleton variant="today" />}>
      <TodayScreen />
    </BrowserOnly>
  );
}
