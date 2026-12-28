"use client";

import { useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ExternalLink, Library, Pencil, Plus } from "lucide-react";
import { CoachEntry } from "@/components/coach";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { Screen } from "@/components/app/screen";
import { useUserData } from "@/data/hooks";
import { useExerciseSetting, useNow, useUnits } from "@/lib/app-hooks";
import { safeNext } from "@/lib/safe-next";
import {
  getExercise,
  liftTrend,
  personalRecords,
  similarExercises,
  type ExerciseDefinition,
} from "@/domain";
import {
  activeWorkoutOf,
  addExerciseToToday,
  SESSION_PATH,
} from "@/components/workout/session-store";
import { BodyMap } from "./body-map";
import { ExerciseHistory } from "./exercise-history";
import { NextTargetCard } from "./next-target-card";
import { CustomExerciseSheet } from "./custom-exercise-sheet";
import { ExerciseNote } from "./exercise-note";
import { ExerciseRow } from "./exercise-row";
import { ExerciseDemo } from "./exercise-demo";
import { FavoriteToggle } from "./favorite-toggle";
import { EQUIPMENT_LABEL, PATTERN_LABEL, exerciseMeta, muscleLabel } from "./labels";
import { Disclosure } from "@/components/ui/disclosure";

/** `/app/train/exercises/[id]`. */
export function ExerciseDetail() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  // Opened from a workout, Back returns to it.
  const back = safeNext(useSearchParams().get("from"), "/app/train/exercises");
  const { data, loading } = useUserData();
  const def = getExercise(id, data.customExercises);

  if (loading) return <DetailSkeleton />;
  if (!def) {
    return (
      <Screen>
        <PageHeader title="Exercise" back={back} size="md" />
        <EmptyState
          icon={<Library />}
          title="Exercise not found"
          body="It may have been a custom exercise that was deleted."
          action={<Button href="/app/train/exercises">Open the library</Button>}
        />
      </Screen>
    );
  }
  return <Detail key={def.id} def={def} back={back} />;
}

export function DetailSkeleton() {
  return (
    <div aria-busy className="flex flex-col gap-4 pt-16">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-8 w-64" />
      <Skeleton className="mt-4 h-72 w-full rounded-card" />
    </div>
  );
}

function Detail({ def, back }: { def: ExerciseDefinition; back: string }) {
  const router = useRouter();
  const { data } = useUserData();
  const { mass: unit } = useUnits();
  const setting = useExerciseSetting(def.id);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const isCustom = data.customExercises.some((c) => c.id === def.id);
  const active = activeWorkoutOf(data);

  const now = useNow();
  const trend = useMemo(
    () => liftTrend(data.workouts, def.id, { custom: data.customExercises }),
    [data.workouts, data.customExercises, def.id],
  );
  const logged = trend.sessions.length > 0;
  const prs = useMemo(
    () =>
      personalRecords(
        data.workouts.filter((w) => w.status === "completed"),
        { benchmarks: data.benchmarkResults, custom: data.customExercises },
      )
        .filter((p) => p.exerciseId === def.id)
        .reverse(),
    [data.workouts, data.benchmarkResults, data.customExercises, def.id],
  );
  const similar = useMemo(
    () => similarExercises(def, 5, data.customExercises),
    [def, data.customExercises],
  );

  async function addToToday() {
    setAdding(true);
    try {
      const { started } = await addExerciseToToday(data, def.id);
      toast({
        title: started ? `Workout started with ${def.name}` : `${def.name} added to your workout`,
        type: "success",
      });
      router.push(SESSION_PATH);
    } catch {
      toast({ title: "Could not add it", type: "error" });
      setAdding(false);
    }
  }

  return (
    <Screen>
      <PageHeader
        title={def.name}
        eyebrow={exerciseMeta(def)}
        back={back}
        size="md"
        actions={
          <>
            {isCustom ? (
              <IconButton
                label="Edit exercise"
                icon={<Pencil />}
                onClick={() => setEditing(true)}
              />
            ) : null}
            <FavoriteToggle exerciseId={def.id} name={def.name} />
          </>
        }
      />

      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start lg:gap-10">
        <div className="flex flex-col gap-6">
          <ExerciseDemo exercise={def} />
          {logged ? (
            <ExerciseHistory def={def} trend={trend} records={prs} unit={unit} now={now} />
          ) : null}
          <Button
            variant="ember"
            size="lg"
            block
            leadingIcon={<Plus />}
            loading={adding}
            onClick={addToToday}
          >
            {active ? "Add to today’s session" : "Start a workout with it"}
          </Button>
          <NextTargetCard def={def} unit={unit} />
          {!logged ? (
            <p className="text-15 text-text-2">
              Not logged yet. Your first session sets the baseline.
            </p>
          ) : null}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-15">
            <Fact label="Main" value={def.primaryMuscles.map(muscleLabel).join(", ") || "—"} />
            <Fact label="Also" value={def.secondaryMuscles.map(muscleLabel).join(", ") || "—"} />
            <Fact
              label="Equipment"
              value={def.equipment.map((e) => EQUIPMENT_LABEL[e]).join(", ")}
            />
            <Fact
              label="Movement"
              value={`${PATTERN_LABEL[def.pattern]}${def.compound ? " · compound" : ""}`}
            />
          </dl>
          <Disclosure variant="card" title="Muscle map" contentClassName="px-4 py-5">
            <BodyMap primary={def.primaryMuscles} secondary={def.secondaryMuscles} />
          </Disclosure>
          <div className="rounded-card border border-border bg-surface px-4 py-2">
            <Switch
              checked={setting.avoid}
              onCheckedChange={(v) => void setting.setAvoid(v)}
              label="Don’t recommend"
              description="Never chosen automatically. You can still log it."
            />
          </div>
          <ExerciseNote exerciseId={def.id} />
        </div>

        <div className="flex flex-col gap-8">
          {def.cues.length > 0 ? (
            <section aria-labelledby="cues">
              <h2 id="cues" className="mb-3 label-caps text-text-2">
                How to
              </h2>
              <ol className="flex flex-col gap-2.5">
                {def.cues.map((c, i) => (
                  <li key={i} className="flex gap-3 text-15 text-text">
                    <span className="w-4 shrink-0 font-mono text-13 leading-[22px] text-text-3">
                      {i + 1}
                    </span>
                    {c}
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
          {def.mistakes && def.mistakes.length > 0 ? (
            <section aria-labelledby="mistakes">
              <h2 id="mistakes" className="mb-3 label-caps text-text-2">
                Common mistakes
              </h2>
              <ul className="flex flex-col gap-2.5">
                {def.mistakes.map((m, i) => (
                  <li key={i} className="flex gap-3 text-15 text-text-2">
                    <span aria-hidden className="mt-[9px] size-1 shrink-0 rounded-full bg-text-3" />
                    {m}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {def.videoUrl ? (
            <Button
              href={def.videoUrl}
              target="_blank"
              rel="noreferrer"
              variant="secondary"
              trailingIcon={<ExternalLink />}
              className="self-start"
            >
              Watch a video
            </Button>
          ) : null}

          <CoachEntry
            variant="row"
            title={`Ask the coach about ${def.name}`}
            prompt={`How should I progress my ${def.name}? Anything I should change in how I train it?`}
          />

          {similar.length > 0 ? (
            <section aria-labelledby="similar">
              <h2 id="similar" className="mb-3 label-caps text-text-2">
                Similar exercises
              </h2>
              <div className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">
                {similar.map((s) => (
                  <ExerciseRow
                    key={s.id}
                    exercise={s}
                    href={`/app/train/exercises/${encodeURIComponent(s.id)}`}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </div>
      </div>
      <CustomExerciseSheet
        open={editing}
        onOpenChange={setEditing}
        editing={isCustom ? def : null}
      />
    </Screen>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="label-caps text-text-3">{label}</dt>
      <dd className="text-text">{value}</dd>
    </div>
  );
}
