import type { Metadata } from "next";
import { Screen } from "@/components/app/screen";
import { PlanScreen } from "@/components/billing/plan-screen";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { BrowserOnly } from "@/components/app/browser-only";

export const metadata: Metadata = { title: "Plan" };

function Fallback() {
  return (
    <div aria-hidden className="flex flex-col gap-6">
      <Skeleton className="h-40 w-full rounded-card" />
      <Skeleton className="h-80 w-full rounded-card" />
    </div>
  );
}

export default function Page() {
  return (
    <Screen>
      <PageHeader title="Plan" back="/app/you" backLabel="You" size="md" />
      <BrowserOnly fallback={<Fallback />}>
        <PlanScreen />
      </BrowserOnly>
    </Screen>
  );
}
