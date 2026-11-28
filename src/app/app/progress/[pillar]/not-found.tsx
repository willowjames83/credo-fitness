import { ChartLine } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

export default function PillarNotFound() {
  return (
    <Screen>
      <PageHeader title="Not found" back="/app/progress" size="md" />
      <EmptyState
        icon={<ChartLine />}
        title="There's no pillar by that name"
        body="Credo scores four pillars: strength, cardio, stability and nutrition."
        action={
          <Button variant="secondary" href="/app/progress">
            Back to progress
          </Button>
        }
      />
    </Screen>
  );
}
