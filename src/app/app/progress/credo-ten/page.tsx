import type { Metadata } from "next";
import { Suspense } from "react";
import { CredoTen } from "@/components/benchmarks/credo-ten";
import { BrowserOnly } from "@/components/progress/browser-only";
import { ScreenSkeleton } from "@/components/progress/screen-skeleton";

export const metadata: Metadata = { title: "The Credo Ten" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <BrowserOnly>
        <CredoTen />
      </BrowserOnly>
    </Suspense>
  );
}
