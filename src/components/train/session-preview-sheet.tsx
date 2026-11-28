"use client";

import { useState } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowLeftRight, ArrowUp, Plus, X } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useUserData } from "@/data/hooks";
import { newId, now } from "@/data/repo";
import { useUnits } from "@/lib/app-hooks";
import { alternativesFor, estimateDurationMin, exercisePreferences, getExercise, swapExercise, type Workout } from "@/domain";
import { insertExercises, makeWorkoutExercise, moveExercise, removeExercise, supersetLabels } from "@/domain/engine/logging";
import { PickExerciseSheet } from "@/components/workout/logger-sheets";
import { beginWorkout, SESSION_PATH } from "@/components/workout/session-store";
import { prescriptionLine } from "@/lib/programming";

/**
 * Preview the planned session and adjust it before starting: swap, remove, reorder, add. The
 * edited session starts as the active workout; the program itself is unchanged.
 */
export function SessionPreviewSheet({ open, onOpenChange, initial }: { open: boolean; onOpenChange: (o: boolean) => void; initial: Workout | null }) {
  const [leaving, setLeaving] = useState(false);
  if (leaving && open) setLeaving(false);
  // Starting unmounts the sheet at once (see ChangeSessionSheet): a drawer left mid-close on the
  // hidden hub would host the logger's dialogs.
  if (leaving) return null;
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Before you start" description="Changes apply to this session only.">
      {open && initial ? (
        <PreviewEditor
          key={initial.id}
          initial={initial}
          onLeave={() => {
            setLeaving(true);
            onOpenChange(false);
          }}
        />
      ) : null}
    </Sheet>
  );
}

function PreviewEditor({ initial, onLeave }: { initial: Workout; onLeave: () => void }) {
  const { data } = useUserData();
  const { mass: unit } = useUnits();
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [picking, setPicking] = useState<{ mode: "add" } | { mode: "swap"; id: string } | null>(null);
  const [starting, setStarting] = useState(false);
  const labels = supersetLabels(draft.exercises);
  const inSession = new Set(draft.exercises.map((e) => e.exerciseId));
  const prefs = exercisePreferences(data);
  const swapping = picking?.mode === "swap" ? draft.exercises.find((e) => e.id === picking.id) : undefined;
  const swappingDef = swapping ? getExercise(swapping.exerciseId, data.customExercises) : undefined;

  async function start() {
    setStarting(true);
    const t = now();
    await beginWorkout(() => ({ ...draft, startedAt: t, createdAt: t, updatedAt: t }));
    // Unmount the sheet before the route changes: updates to the then-hidden hub are deferred.
    flushSync(onLeave);
    router.push(SESSION_PATH);
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="font-mono text-13 text-text-2">
        ~{estimateDurationMin(draft.exercises, data.customExercises)} min · {draft.exercises.length} exercises
      </p>
      <ol className="overflow-hidden rounded-card border border-border [&>*+*]:border-t [&>*+*]:border-border">
        {draft.exercises.map((e, i) => {
          const def = getExercise(e.exerciseId, data.customExercises);
          const name = def?.name ?? e.exerciseId;
          return (
            <li key={e.id} className="flex items-center gap-1 py-2 pr-1 pl-3">
              <span className="w-7 shrink-0 font-mono text-13 text-text-3">{labels.get(e.id) ?? i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-15 font-medium text-text">{name}</p>
                <p className="font-mono text-13 text-text-2">{prescriptionLine(e, unit, def)}</p>
              </div>
              <IconButton label={`Swap ${name}`} icon={<ArrowLeftRight />} size="md" onClick={() => setPicking({ mode: "swap", id: e.id })} />
              <div className="flex flex-col">
                <IconButton label={`Move ${name} up`} icon={<ArrowUp />} size="sm" disabled={i === 0} onClick={() => setDraft((d) => moveExercise(d, i, i - 1))} />
                <IconButton
                  label={`Move ${name} down`}
                  icon={<ArrowDown />}
                  size="sm"
                  disabled={i === draft.exercises.length - 1}
                  onClick={() => setDraft((d) => moveExercise(d, i, i + 1))}
                />
              </div>
              <IconButton label={`Remove ${name}`} icon={<X />} size="md" onClick={() => setDraft((d) => removeExercise(d, e.id))} />
            </li>
          );
        })}
      </ol>
      <Button variant="secondary" leadingIcon={<Plus />} onClick={() => setPicking({ mode: "add" })}>
        Add exercise
      </Button>
      <Button variant="ember" size="lg" block loading={starting} disabled={draft.exercises.length === 0} onClick={start}>
        Start this session
      </Button>

      <PickExerciseSheet
        open={picking?.mode === "add"}
        onOpenChange={(o) => !o && setPicking(null)}
        title="Add exercise"
        exclude={inSession}
        onPick={(def) => setDraft((d) => insertExercises(d, [makeWorkoutExercise(data, def.id, { now: now(), newId, bodyMassKg: d.bodyMassKg })]))}
      />
      <PickExerciseSheet
        open={picking?.mode === "swap"}
        onOpenChange={(o) => !o && setPicking(null)}
        title="Swap exercise"
        description={swappingDef ? `Instead of ${swappingDef.name}` : undefined}
        exclude={inSession}
        pickLabel="Swap to"
        suggestionsTitle="Same movement"
        suggestions={
          swappingDef
            ? alternativesFor(swappingDef, { exclude: [...inSession], favorites: prefs.favorites, avoid: prefs.avoid, custom: data.customExercises, limit: 8 })
            : []
        }
        onPick={(def) => {
          if (!swapping) return;
          setDraft((d) => swapExercise(d, swapping.id, def.id, { data, now: now(), newId }));
        }}
      />
    </div>
  );
}
