"use client";

import { useMemo } from "react";
import { Dumbbell } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SectionHeader } from "@/components/ui/section-header";
import { useUserData } from "@/data/hooks";
import { LIFT_WINDOW_WEEKS, liftsByImportance } from "@/domain";
import { useNow, useUnits } from "@/lib/app-hooks";
import { LiftList } from "./lifts";

const WEEK = 7 * 86_400_000;

/**
 * `/app/progress/lifts`: every lift the user has logged, the plan's main lifts and favourites
 * first, each with its current value and change. Each row opens the exercise's history.
 */
export function LiftsScreen() {
  const { data } = useUserData();
  const now = useNow();
  const units = useUnits();
  const all = useMemo(() => liftsByImportance(data, now), [data, now]);
  const since = now - LIFT_WINDOW_WEEKS * WEEK;
  const recent = all.filter((l) => (l.trend.lastAt ?? 0) >= since);
  const older = all.filter((l) => (l.trend.lastAt ?? 0) < since);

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
        <div className="flex flex-col gap-8">
          {recent.length > 0 ? (
            <section aria-labelledby="lifts-recent">
              <SectionHeader
                title={<span id="lifts-recent">Last {LIFT_WINDOW_WEEKS} weeks</span>}
                action={<span className="pr-2 font-mono text-13 text-text-3">{recent.length}</span>}
              />
              <LiftList
                lifts={recent}
                unit={units.mass}
                now={now}
                custom={data.customExercises}
                label="Lifts trained recently"
              />
            </section>
          ) : null}
          {older.length > 0 ? (
            <section aria-labelledby="lifts-older">
              <SectionHeader
                title={<span id="lifts-older">Earlier</span>}
                action={<span className="pr-2 font-mono text-13 text-text-3">{older.length}</span>}
              />
              <LiftList
                lifts={older}
                unit={units.mass}
                now={now}
                custom={data.customExercises}
                label="Lifts trained earlier"
              />
            </section>
          ) : null}
        </div>
      )}
    </Screen>
  );
}
