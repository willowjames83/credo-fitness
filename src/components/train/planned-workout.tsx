"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LayoutList, Play } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { activeWorkoutOf, beginWorkout, SESSION_PATH } from "@/components/workout/session-store";
import { useUserData } from "@/data/hooks";
import { newId, now as clock } from "@/data/repo";
import { getExercise, nextSession, weekSessionsPlan } from "@/domain";
import { useNow } from "@/lib/app-hooks";
import { safeNext } from "@/lib/safe-next";
import { exerciseHref, plannedDay, plannedWorkoutHref, upcomingSessions } from "@/lib/session-plan";
import { SessionExercises } from "./session-exercises";

export function PlannedWorkoutSkeleton() {
  return (
    <div aria-busy className="flex flex-col gap-4 pt-15">
      <Skeleton className="h-64 w-full rounded-card" />
      <Skeleton className="h-13 w-full" />
      <Skeleton className="h-80 w-full rounded-card" />
    </div>
  );
}

/** `/app/train/workout?day=<id>`: one coming workout of the active plan in full, and Start. */
export function PlannedWorkout() {
  const { data, loading } = useUserData();
  const search = useSearchParams();
  const dayId = search.get("day");
  const back = safeNext(search.get("from"), "/app/train");
  const router = useRouter();
  const t = useNow();
  const now = Math.floor(t / 60_000) * 60_000;
  const [starting, setStarting] = useState(false);
  const model = useMemo(() => {
    const next = loading ? null : nextSession(data, now);
    if (!next) return null;
    const session = upcomingSessions(data, next, weekSessionsPlan(data, now), now).find((u) => u.day.id === dayId);
    return session ? { next, session } : null;
  }, [data, loading, now, dayId]);

  if (loading) return <PlannedWorkoutSkeleton />;
  if (!model) {
    return (
      <Screen>
        <PageHeader title="Workout" back={back} size="md" />
        <EmptyState
          icon={<LayoutList />}
          title="Not in your plan"
          body="Your plan has changed since this was made."
          action={<Button href="/app/train">See your next workout</Button>}
        />
      </Screen>
    );
  }

  const { next, session } = model;
  const { workout, minutes, lead } = session;
  const here = plannedWorkoutHref(session.day.id, back);
  // Not the one being started here: the button keeps its label until the session opens.
  const hasActive = !starting && !!activeWorkoutOf(data);

  async function start() {
    setStarting(true);
    try {
      // The workout on screen, built again so its sets get their own ids and start time.
      await beginWorkout(() => plannedDay(data, next, session.day, clock(), newId).workout);
      router.push(SESSION_PATH);
    } catch {
      toast({ title: "Could not start it", type: "error" });
      setStarting(false);
    }
  }

  return (
    <Screen>
      <PageHeader
        title={session.label}
        back={back}
        size="lg"
        photo={lead?.photo}
        photoLink={lead ? { href: exerciseHref(lead.exerciseId, here), label: getExercise(lead.exerciseId, data.customExercises)?.name ?? "" } : undefined}
        description={
          <>
            <span className="whitespace-nowrap">
              Day <span className="font-mono">{session.dayIndex + 1}</span> of <span className="font-mono">{next.program.days.length}</span>
            </span>{" "}
            · <span className="font-mono whitespace-nowrap">~{minutes} min</span> ·{" "}
            <span className="whitespace-nowrap">
              <span className="font-mono">{workout.exercises.length}</span> exercises
            </span>
          </>
        }
      />
      <div className="flex flex-col gap-3">
        <Button variant="ember" size="lg" block leadingIcon={<Play />} loading={starting} disabled={hasActive} onClick={start}>
          {hasActive ? "Finish your current workout first" : "Start this workout"}
        </Button>
        {session.status === "next" ? null : (
          <p className="text-13 text-text-2">
            {next.day.label} is next. Start this one and your plan carries on after it.
          </p>
        )}
        <SessionExercises workout={workout} data={data} from={here} className="mt-1" />
      </div>
    </Screen>
  );
}
