"use client";

import { useMemo } from "react";
import { ExternalLink } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useUserData } from "@/data/hooks";
import { exerciseHistory, formatMass, liftMeasure, type ExerciseDefinition, type MassUnit } from "@/domain";
import { ExerciseNote } from "@/components/exercises/exercise-note";
import { exerciseMeta } from "@/components/exercises/labels";
import { MovementPhoto } from "@/components/exercises/movement-photo";
import { exercisePhoto } from "@/lib/movement-photos";
import { sessionBestText } from "./format";

const dateFmt = new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric" });

/** Cues, mistakes, demo link, the user's note and recent history — without leaving the workout. */
export function ExerciseInfoSheet({
  open,
  onOpenChange,
  def,
  unit,
  excludeWorkoutId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  def: ExerciseDefinition;
  unit: MassUnit;
  excludeWorkoutId?: string;
}) {
  const { data } = useUserData();
  const photo = exercisePhoto(def.id);
  const history = useMemo(
    () =>
      exerciseHistory(
        data.workouts.filter((w) => w.id !== excludeWorkoutId),
        def.id,
        { custom: data.customExercises },
      )
        .slice(-5)
        .reverse(),
    [data.workouts, data.customExercises, def.id, excludeWorkoutId],
  );
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={def.name} description={exerciseMeta(def)}>
      <div className="flex flex-col gap-6">
        {photo ? <MovementPhoto photo={photo} eager className="aspect-square w-full rounded-card" /> : null}
        {def.cues.length > 0 ? (
          <section>
            <h3 className="mb-2 label-caps text-text-2">Cues</h3>
            <ol className="flex flex-col gap-2">
              {def.cues.map((c, i) => (
                <li key={i} className="flex gap-3 text-15 text-text">
                  <span className="w-4 shrink-0 font-mono text-13 leading-[22px] text-text-3">{i + 1}</span>
                  {c}
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        {def.mistakes && def.mistakes.length > 0 ? (
          <section>
            <h3 className="mb-2 label-caps text-text-2">Common mistakes</h3>
            <ul className="flex flex-col gap-2">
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
          <Button href={def.videoUrl} target="_blank" rel="noreferrer" variant="secondary" trailingIcon={<ExternalLink />} className="self-start">
            Watch a demo
          </Button>
        ) : null}
        <ExerciseNote exerciseId={def.id} />
        <section>
          <h3 className="mb-2 label-caps text-text-2">Recent sessions</h3>
          {history.length === 0 ? (
            <p className="text-15 text-text-2">No history yet — today sets the baseline.</p>
          ) : (
            <ul className="overflow-hidden rounded-card border border-border [&>*+*]:border-t [&>*+*]:border-border">
              {history.map((h) => (
                <li key={h.workoutId} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="text-15 text-text">{dateFmt.format(h.at)}</span>
                  <span className="flex items-baseline gap-3 font-mono text-15 text-text">
                    {sessionBestText(h, def.tracking, unit)}
                    {h.e1rmKg > 0 && liftMeasure(def) === "e1rm" ? <span className="text-13 text-text-2">e1RM {formatMass(h.e1rmKg, unit)}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <Button href={`/app/train/exercises/${encodeURIComponent(def.id)}`} variant="ghost" className="self-start">
          Open in library
        </Button>
      </div>
    </Sheet>
  );
}
