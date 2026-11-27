import type { Metadata } from "next";
import { CredoTen } from "@/components/benchmarks/credo-ten";
import { BrowserOnly } from "@/components/app/browser-only";
import { ScreenSkeleton } from "@/components/progress/screen-skeleton";

export const metadata: Metadata = { title: "The Credo Ten" };

export default function Page() {
  return (
    <BrowserOnly fallback={<ScreenSkeleton />}>
      <CredoTen />
    </BrowserOnly>
  );
}
