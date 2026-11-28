"use client";

import { useMemo } from "react";
import { Dumbbell } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SectionHeader } from "@/components/ui/section-header";
import { useUserData } from "@/data/hooks";
import { liftsByImportance } from "@/domain";
import { useNow, useUnits } from "@/lib/app-hooks";
import { LiftList } from "./lifts";

/**
 * `/app/progress/lifts`: the plan's main lifts first, each with its current value and what its
 * change compares; every other lift ever logged one tap down (favourites, then the most trained).
 * Each row opens the exercise's history.
 */
export function LiftsScreen() {
  const { data } = useUserData();
  const now = useNow();
  const units = useUnits();
  const all = useMemo(() => liftsByImportance(data, now), [data, now]);
  const main = all.filter((l) => l.reason === "plan");
  const rest = all.filter((l) => l.reason !== "plan");
  // Without a plan (or before its main lifts are logged), the most important lifts lead instead.
  const lead = main.length > 0 ? main : rest.slice(0, 5);
  const other = main.length > 0 ? rest : rest.slice(5);

  return (
    <Screen>
      <PageHeader title="Lifts" back="/app/progress" />
      {all.length === 0 ? (
        <EmptyState
          icon={<Dumbbell />}
          title="No lifts yet"
          body="Finish a workout and each lift shows its progress here."
          action={
            <Button variant="primary" href="/app/train/session?start=next">
              Start a workout
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          <section aria-labelledby="lifts-main">
            <SectionHeader title={<span id="lifts-main">{main.length > 0 ? "Main lifts" : "Your lifts"}</span>} />
            <LiftList lifts={lead} unit={units.mass} now={now} custom={data.customExercises} label={main.length > 0 ? "Main lifts" : "Your lifts"} />
          </section>
          {other.length > 0 ? (
            <div className="overflow-hidden rounded-card border border-border bg-surface">
              <Disclosure title="Other lifts" value={`${other.length}`} contentClassName="px-0 pb-0">
                <div className="border-t border-border [&_ul]:rounded-none [&_ul]:border-0">
                  <LiftList lifts={other} unit={units.mass} now={now} custom={data.customExercises} label="Other lifts" />
                </div>
              </Disclosure>
            </div>
          ) : null}
        </div>
      )}
    </Screen>
  );
}
