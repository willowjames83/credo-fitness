import type { Metadata } from "next";
import { BrowserOnly } from "@/components/app/browser-only";
import { SessionDetail } from "@/components/progress/session-detail";
import { ScreenSkeleton } from "@/components/progress/screen-skeleton";

export const metadata: Metadata = { title: "Session" };

export default function Page() {
  return (
    <BrowserOnly fallback={<ScreenSkeleton variant="detail" />}>
      <SessionDetail />
    </BrowserOnly>
  );
}
