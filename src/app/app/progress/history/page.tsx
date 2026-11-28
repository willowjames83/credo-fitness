import type { Metadata } from "next";
import { BrowserOnly } from "@/components/app/browser-only";
import { HistoryScreen } from "@/components/progress/history-screen";
import { ScreenSkeleton } from "@/components/progress/screen-skeleton";

export const metadata: Metadata = { title: "History" };

export default function Page() {
  return (
    <BrowserOnly fallback={<ScreenSkeleton variant="list" />}>
      <HistoryScreen />
    </BrowserOnly>
  );
}
