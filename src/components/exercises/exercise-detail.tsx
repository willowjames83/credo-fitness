"use client";

import { useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ChevronDown, ExternalLink, Library, Pencil, Plus } from "lucide-react";
import { CoachEntry } from "@/components/coach";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Stat } from "@/components/ui/stat";
import { toast } from "@/components/ui/toast";
import { LineChart } from "@/components/charts/line-chart";
import { Screen } from "@/components/app/screen";
import { useUserData } from "@/data/hooks";
import { useExerciseSetting, useUnits } from "@/lib/app-hooks";
import {
  displayMassValue,
  exerciseHistory,
  getExercise,
  personalRecords,
  similarExercises,
  type ExerciseDefinition,
} from "@/domain";
import {
  activeWorkoutOf,
  addExerciseToToday,
  SESSION_PATH,
} from "@/components/workout/session-store";
import { e1rmNumber, massNumber, sessionBestText } from "@/components/workout/format";
import { BodyMap } from "./body-map";
import { NextTargetCard } from "./next-target-card";
import { CustomExerciseSheet } from "./custom-exercise-sheet";
import { ExerciseNote } from "./exercise-note";
import { ExerciseRow } from "./exercise-row";
import { FavoriteToggle } from "./favorite-toggle";
import { EQUIPMENT_LABEL, PATTERN_LABEL, exerciseMeta, muscleLabel } from "./labels";

const dateFmt = new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric" });
const longDate = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

/** `/app/train/exercises/[id]`. */
export function ExerciseDetail() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const { data, loading } = useUserData();
  const def = getExercise(id, data.customExercises);

  if (loading) return <DetailSkeleton />;
  if (!def) {
    return (
      <Screen>
        <PageHeader title="Exercise" back="/app/train/exercises" size="md" />
        <EmptyState
          icon={<Library />}
          title="Exercise not found"
          body="It may have been a custom exercise that was deleted."
          action={<Button href="/app/train/exercises">Open the library</Button>}
        />
      </Screen>
    );
  }
  return <Detail key={def.id} def={def} />;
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

function Detail({ def }: { def: ExerciseDefinition }) {
  const router = useRouter();
  const { data } = useUserData();
  const { mass: unit } = useUnits();
  const setting = useExerciseSetting(def.id);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const isCustom = data.customExercises.some((c) => c.id === def.id);
  const active = activeWorkoutOf(data);

  const history = useMemo(
    () =>
      exerciseHistory(
        data.workouts.filter((w) => w.status === "completed"),
        def.id,
        { custom: data.customExercises },
      ),
    [data.workouts, data.customExercises, def.id],
  );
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

  const loaded = history.some((h) => h.e1rmKg > 0);
  const metric = loaded
    ? "e1rm"
    : def.tracking === "duration"
      ? "duration"
      : def.tracking === "carry"
        ? "distance"
        : "reps";
  const points = history
    .map((h) => ({
      x: h.at,
      y:
        metric === "e1rm"
          ? displayMassValue(h.e1rmKg, unit)
          : metric === "duration"
            ? h.maxDurationS
            : metric === "distance"
              ? h.maxDistanceM
              : h.maxReps,
    }))
    .filter((p) => p.y > 0);
  const best = loaded ? history.reduce((a, h) => (h.e1rmKg > a.e1rmKg ? h : a), history[0]!) : null;
  const metricLabel =
    metric === "e1rm"
      ? `Estimated 1RM (${unit})`
      : metric === "duration"
        ? "Longest hold (s)"
        : metric === "distance"
          ? "Longest carry (m)"
          : "Most reps";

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
        back="/app/train/exercises"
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
          <details className="group rounded-card border border-border bg-surface">
            <summary className="flex min-h-13 cursor-pointer list-none items-center gap-2 px-4 text-15 font-medium text-text [&::-webkit-details-marker]:hidden">
              <span className="flex-1">Muscle map</span>
              <ChevronDown aria-hidden className="size-[18px] text-text-3 transition-transform group-open:rotate-180" />
            </summary>
            <div className="border-t border-border px-4 py-5">
              <BodyMap primary={def.primaryMuscles} secondary={def.secondaryMuscles} />
            </div>
          </details>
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
              Watch a demo
            </Button>
          ) : null}

          <section aria-labelledby="history">
            <h2 id="history" className="mb-3 label-caps text-text-2">
              Your history
            </h2>
            {history.length === 0 ? (
              <p className="rounded-card border border-dashed border-border px-4 py-5 text-15 text-text-2">
                Not logged yet. Your first session sets the baseline.
              </p>
            ) : (
              <div className="flex flex-col gap-5">
                <div className="grid grid-cols-3 gap-3 rounded-card border border-border bg-surface p-4">
                  <Stat label="Sessions" value={history.length} size="sm" />
                  {best ? (
                    <Stat
                      label="Best e1RM"
                      value={e1rmNumber(best.e1rmKg, unit)}
                      unit={unit}
                      size="sm"
                    />
                  ) : (
                    <Stat
                      label="Best"
                      value={sessionBestText(history[history.length - 1]!, def.tracking, unit)}
                      size="sm"
                    />
                  )}
                  <Stat label="Records" value={prs.length} size="sm" />
                </div>
                {points.length >= 2 ? (
                  <div className="rounded-card border border-border bg-surface px-2 pt-3 pb-1">
                    <p className="px-2 text-13 text-text-2">{metricLabel}</p>
                    <LineChart
                      label={`${metricLabel} over time`}
                      series={{ label: metric === "e1rm" ? "e1RM" : metricLabel, points }}
                      tone="strength"
                      height={180}
                      formatX={(x) => dateFmt.format(x)}
                      formatY={(y) => String(Math.round(y))}
                    />
                  </div>
                ) : null}
                {prs.length > 0 ? (
                  <div>
                    <h3 className="mb-2 text-13 font-semibold text-text-2">Records</h3>
                    <ul className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">
                      {prs.slice(0, 4).map((p) => (
                        <li
                          key={p.workoutId}
                          className="flex items-center justify-between gap-3 px-4 py-3"
                        >
                          <span className="text-15 text-text">{longDate.format(p.achievedAt)}</span>
                          <span className="font-mono text-15 text-text">
                            {massNumber(p.set.massKg, unit)} × {p.set.reps}
                            <span className="ml-2 text-13 text-ember-ink">
                              {p.kind === "reps" ? "rep record" : e1rmNumber(p.e1rmKg, unit)}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <div>
                  <h3 className="mb-2 text-13 font-semibold text-text-2">Recent sessions</h3>
                  <ul className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">
                    {[...history]
                      .reverse()
                      .slice(0, 5)
                      .map((h) => (
                        <li
                          key={h.workoutId}
                          className="flex items-center justify-between gap-3 px-4 py-3"
                        >
                          <span className="text-15 text-text">{dateFmt.format(h.at)}</span>
                          <span className="flex items-baseline gap-3 font-mono text-15 text-text">
                            <span className="text-13 text-text-2">{h.sets} sets</span>
                            {sessionBestText(h, def.tracking, unit)}
                          </span>
                        </li>
                      ))}
                  </ul>
                </div>
              </div>
            )}
          </section>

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
