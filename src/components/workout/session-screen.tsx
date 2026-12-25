"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Dumbbell, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
import { useUserData } from "@/data/hooks";
import { useUnits } from "@/lib/app-hooks";
import type { Workout } from "@/domain";
import { AccountPrompt } from "./account-prompt";
import { finishedCount, workoutFinished } from "./milestones";
import { activeWorkoutOf, parseStartRequest, startWorkout, SESSION_PATH } from "./session-store";
import { WorkoutLogger } from "./workout-logger";
import { ShareButton } from "@/components/share";
import { WorkoutSummary } from "./workout-summary";

type Phase =
  | { kind: "loading" }
  | { kind: "active"; workout: Workout }
  | { kind: "summary"; workoutId: string; record?: Workout }
  | { kind: "none"; reason?: "no-program" };

/**
 * `/app/train/session`: resumes the active workout if there is one, otherwise starts what the
 * URL asks for (`?start=next`, `?start=empty`, `?day=<id>`, `?exercise=<id>`). After finishing
 * it shows the summary (`?summary=<id>`, so a reload never starts another workout).
 */
export function SessionScreen() {
  const { data, loading } = useUserData();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const started = useRef(false);
  const doneRef = useRef<HTMLButtonElement>(null);
  const { mass } = useUnits();

  // Decides once, after local data has loaded, what this visit is (resume / summary / start).
  /* eslint-disable react-hooks/set-state-in-effect -- reads IndexedDB-backed data and the URL once */
  useEffect(() => {
    if (loading || started.current) return;
    started.current = true;
    const active = activeWorkoutOf(data);
    if (active) {
      setPhase({ kind: "active", workout: active });
      window.history.replaceState(null, "", SESSION_PATH);
      return;
    }
    const q = new URLSearchParams(window.location.search);
    const summary = q.get("summary");
    if (summary) {
      setPhase({ kind: "summary", workoutId: summary });
      return;
    }
    const req = parseStartRequest(window.location.search);
    if (!req) {
      setPhase({ kind: "none" });
      return;
    }
    void startWorkout(data, req).then((w) => {
      window.history.replaceState(null, "", SESSION_PATH);
      setPhase(w ? { kind: "active", workout: w } : { kind: "none", reason: "no-program" });
    });
  }, [loading, data]);
  /* eslint-enable react-hooks/set-state-in-effect */

  if (phase.kind === "loading") {
    return (
      <div className="flex min-h-[70dvh] items-center justify-center text-text-3 animate-rise [animation-delay:300ms]">
        <Spinner size={20} label="Opening your workout" />
      </div>
    );
  }

  if (phase.kind === "active") {
    return (
      <WorkoutLogger
        initial={phase.workout}
        onFinished={(w) => {
          workoutFinished(finishedCount(data.workouts, w));
          window.history.replaceState(
            null,
            "",
            `${SESSION_PATH}?summary=${encodeURIComponent(w.id)}`,
          );
          window.scrollTo({ top: 0 });
          setPhase({ kind: "summary", workoutId: w.id, record: w });
        }}
      />
    );
  }

  if (phase.kind === "summary") {
    const w =
      data.workouts.find((x) => x.id === phase.workoutId && x.status === "completed") ??
      phase.record;
    if (!w) {
      return loading ? null : (
        <div className="pt-safe">
          <EmptyState
            icon={<Dumbbell />}
            title="Workout not found"
            body="It may have been deleted."
            action={<Button href="/app/train">Back to Train</Button>}
          />
        </div>
      );
    }
    return (
      <div className="mx-auto max-w-[560px] pt-[calc(var(--safe-top)+32px)] pb-10">
        <WorkoutSummary
          workout={w}
          data={data}
          unit={mass}
          celebrate
          actions={
            <>
              <AccountPrompt
                workoutId={w.id}
                finished={finishedCount(data.workouts, w)}
                onDismissed={() => doneRef.current?.focus()}
              />
              <Button ref={doneRef} variant="ember" size="lg" block onClick={() => router.push("/app")}>
                Done
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <ShareButton target={{ kind: "workout", workout: w }} label="Share workout" text variant="ghost" />
                <Button variant="ghost" href="/app/train">
                  Back to Train
                </Button>
              </div>
            </>
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[560px] pt-[calc(var(--safe-top)+48px)]">
      <EmptyState
        icon={<Dumbbell />}
        title={
          phase.reason === "no-program" ? "No program session to start" : "No workout in progress"
        }
        body={
          phase.reason === "no-program"
            ? "Pick a program to get a session planned for you, or start an empty workout."
            : "Start today’s session from Train, or log a workout from scratch."
        }
        action={
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button variant="ember" leadingIcon={<Plus />} onClick={() => startEmpty()}>
              Start an empty workout
            </Button>
            <Button
              variant="secondary"
              href={phase.reason === "no-program" ? "/app/train/programs" : "/app/train"}
            >
              {phase.reason === "no-program" ? "Choose a program" : "Back to Train"}
            </Button>
          </div>
        }
      />
    </div>
  );

  function startEmpty() {
    void startWorkout(data, { kind: "empty" }).then((w) => {
      if (w) setPhase({ kind: "active", workout: w });
    });
  }
}
