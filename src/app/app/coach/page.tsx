import type { Metadata } from "next";
import { Suspense } from "react";
import { Screen } from "@/components/app/screen";
import { CoachScreen } from "@/components/coach/coach-screen";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Coach" };

export default function Page() {
  return (
    <Screen>
      {/* The screen reads ?q= and ?intent= (runtime data), so it renders inside a boundary. */}
      <Suspense
        fallback={
          <div className="flex flex-col gap-4 pt-16" aria-busy aria-label="Loading the coach">
            <Skeleton className="h-8 w-2/3 rounded-control" />
            <Skeleton className="h-24 rounded-card" />
          </div>
        }
      >
        <CoachScreen />
      </Suspense>
    </Screen>
  );
}
