"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { SectionHeader } from "@/components/ui/section-header";
import { ShareSheet } from "@/components/share/share-sheet";
import { SharedLinksList } from "@/components/share/shared-links-list";
import {
  CARD_DIMENSIONS,
  prCardModel,
  scoreCardModel,
  workoutCardModel,
  type CardModel,
  type CardSize,
  type CardVariant,
} from "@/components/share/card-model";
import { renderCard } from "@/components/share/render";
import { useUserData } from "@/data/hooks";
import { computeScores, getExercise, personalRecords, weekOverWeekDelta } from "@/domain";
import { workoutShareSnapshot } from "@/domain/coach";
import { useNow } from "@/lib/app-hooks";
import { workoutPhoto, type MovementPhoto } from "@/lib/movement-photos";

function Card({ model, variant, size, photo }: { model: CardModel; variant: CardVariant; size: CardSize; photo?: MovementPhoto | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    void renderCard(model, { variant, size, photo, canvas: ref.current }).then(() => setDone(true));
  }, [model, variant, size, photo]);
  const { width, height } = CARD_DIMENSIONS[size];
  return (
    <figure className="flex flex-col gap-1.5">
      <canvas
        ref={ref}
        width={width}
        height={height}
        data-card={`${model.kind}-${variant}-${size}`}
        data-rendered={done ? "true" : undefined}
        className="w-full rounded-[10px] border border-border"
      />
      <figcaption className="text-11 text-text-3">
        {model.kind} · {variant} · {size}
      </figcaption>
    </figure>
  );
}

export function SharePreview() {
  const { data, loading } = useUserData();
  const now = useNow();
  const [open, setOpen] = useState<"pr" | "workout" | "score" | "program" | null>(null);

  const content = useMemo(() => {
    if (loading) return null;
    const pr = personalRecords(data.workouts, { asOf: now, benchmarks: data.benchmarkResults }).at(-1) ?? null;
    const workout = [...data.workouts].filter((w) => w.status === "completed").sort((a, b) => b.startedAt - a.startedAt)[0] ?? null;
    const scores = computeScores(data, now);
    const unit = data.profile?.units.mass ?? "lb";
    return {
      pr,
      workout,
      photo: workout ? workoutPhoto(workout, data.customExercises) : null,
      scores,
      delta: weekOverWeekDelta(data, now).credo,
      program: data.programs[0] ?? null,
      models: [
        pr ? prCardModel(pr, { exerciseName: getExercise(pr.exerciseId, data.customExercises)?.name ?? "Lift", unit }) : null,
        workout ? workoutCardModel(workoutShareSnapshot(workout, data)) : null,
        scoreCardModel(scores, { delta: weekOverWeekDelta(data, now).credo }),
      ].filter((m): m is CardModel => m !== null),
    };
  }, [data, loading, now]);

  if (!content) return <p className="text-15 text-text-2">Loading…</p>;
  if (!data.workouts.length) {
    return (
      <Button href="/app/dev/seed?next=/app/dev/share" variant="secondary">
        Seed demo data first
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-10 pb-10">
      <section className="flex flex-wrap gap-2">
        {content.pr ? <Button size="sm" variant="secondary" onClick={() => setOpen("pr")}>Share PR</Button> : null}
        {content.workout ? <Button size="sm" variant="secondary" onClick={() => setOpen("workout")}>Share workout</Button> : null}
        <Button size="sm" variant="secondary" onClick={() => setOpen("score")}>Share score</Button>
        {content.program ? <Button size="sm" variant="secondary" onClick={() => setOpen("program")}>Share program</Button> : null}
      </section>

      {content.models.map((model) => (
        <section key={model.kind} className="flex flex-col gap-4">
          <SectionHeader title={model.kind === "pr" ? "PR" : model.kind === "workout" ? "Workout" : "Credo Score"} />
          <div className="grid grid-cols-2 gap-3">
            <Card model={model} variant="paper" size="square" />
            <Card model={model} variant="ink" size="square" />
            <Card model={model} variant="paper" size="story" />
            <Card model={model} variant="ink" size="story" />
            {model.kind === "workout" && content.photo ? (
              <>
                <Card model={model} variant="photo" size="square" photo={content.photo} />
                <Card model={model} variant="photo" size="story" photo={content.photo} />
              </>
            ) : null}
          </div>
        </section>
      ))}

      <section className="flex flex-col gap-4">
        <SectionHeader title="Your shared links" />
        <SharedLinksList />
      </section>

      {content.pr ? <ShareSheet kind="pr" record={content.pr} open={open === "pr"} onOpenChange={(o) => setOpen(o ? "pr" : null)} /> : null}
      {content.workout ? (
        <ShareSheet kind="workout" workout={content.workout} open={open === "workout"} onOpenChange={(o) => setOpen(o ? "workout" : null)} />
      ) : null}
      <ShareSheet kind="score" scores={content.scores} delta={content.delta} open={open === "score"} onOpenChange={(o) => setOpen(o ? "score" : null)} />
      {content.program ? (
        <ShareSheet kind="program" program={content.program} open={open === "program"} onOpenChange={(o) => setOpen(o ? "program" : null)} />
      ) : null}
    </div>
  );
}
