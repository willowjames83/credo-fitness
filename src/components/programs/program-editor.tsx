"use client";

import { useDeferredValue, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowLeftRight, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { TextField } from "@/components/ui/text-field";
import { Sheet } from "@/components/ui/sheet";
import { Stepper } from "@/components/ui/stepper";
import { Select } from "@/components/ui/select";
import { useUserData } from "@/data/hooks";
import { METCON_GROUP, ROLES, describeProgression, editDayExercise, getExercise, isCardio, isMetcon, metconNote, metconTarget, inferRole, type ExerciseDefinition, type ExerciseRole, type Program, type ProgramDay, type ProgramExercise, type ProgressionMode, auditContextFor } from "@/domain";
import { PlanVolume } from "@/components/volume/plan-volume";
import { useNow } from "@/lib/app-hooks";
import { ROLE_LABEL, progressionName } from "@/lib/programming";
import { gymEquipment } from "./program-store";
import { moveItem, supersetLabels } from "@/domain/engine/logging";
import { PickExerciseSheet } from "@/components/workout/logger-sheets";
import { restText, targetText } from "@/components/workout/format";
import { Disclosure } from "@/components/ui/disclosure";

const GROUPS = ["A", "B", "C", "D", "E"];
const MODES: ProgressionMode[] = ["linear", "double", "top_set", "reps_to_load", "time_distance"];

/** Edit a program's name, days and exercises (sets, reps, rest, supersets, notes). Saves as a whole. */
export function ProgramEditor({ initial, onSave, onCancel }: { initial: Program; onSave: (p: Program) => Promise<void> | void; onCancel: () => void }) {
  const { data } = useUserData();
  const [draft, setDraft] = useState<Program>(initial);
  const [editing, setEditing] = useState<{ day: number; index: number } | null>(null);
  const [picking, setPickingState] = useState<{ day: number; swapIndex?: number } | null>(null);
  // The target survives the sheet closing (e.g. while a custom exercise is being created).
  const target = useRef<{ day: number; swapIndex?: number } | null>(null);
  const setPicking = (p: { day: number; swapIndex?: number } | null) => {
    if (p) target.current = p;
    setPickingState(p);
  };
  const [saving, setSaving] = useState(false);
  const now = useNow();
  const minute = Math.floor(now / 60_000) * 60_000;
  const ctx = useMemo(() => auditContextFor(data, minute, gymEquipment(data)), [data, minute]);
  const live = useDeferredValue(draft);

  const setDay = (di: number, fn: (d: ProgramDay) => ProgramDay) =>
    setDraft((p) => ({ ...p, days: p.days.map((d, i) => (i === di ? fn(d) : d)) }));
  const setExercise = (di: number, ei: number, patch: Partial<ProgramExercise>) =>
    setDay(di, (d) => ({ ...d, exercises: editDayExercise(d.exercises, ei, patch) }));

  const current = editing ? draft.days[editing.day]?.exercises[editing.index] : undefined;
  const currentDef = current ? getExercise(current.exerciseId, data.customExercises) : undefined;
  const targetStep = currentDef?.pattern === "cardio" ? 50 : currentDef?.tracking === "duration" || currentDef?.tracking === "carry" ? 5 : 1;

  function pick(def: ExerciseDefinition) {
    if (!target.current) return;
    const { day, swapIndex } = target.current;
    if (swapIndex != null) {
      const old = draft.days[day]?.exercises[swapIndex];
      setExercise(day, swapIndex, {
        exerciseId: def.id,
        rationale: null,
        // A station's numbers follow the movement: metres on the sled, reps with a kettlebell.
        ...(old && isMetcon(old) ? { ...metconTarget(def, old), notes: metconNote(def, old.exerciseId) } : {}),
      });
      return;
    }
    const pe: ProgramExercise = {
      exerciseId: def.id,
      sets: def.defaults.sets,
      repMin: def.defaults.repMin,
      repMax: def.defaults.repMax,
      restS: def.defaults.restS,
      supersetGroup: null,
    };
    setDay(day, (d) => ({ ...d, exercises: [...d.exercises, pe] }));
  }

  async function save() {
    setSaving(true);
    const days = draft.days.map((d, i) => ({ ...d, label: d.label.trim() || `Day ${i + 1}` }));
    await onSave({ ...draft, name: draft.name.trim() || "My program", days, daysPerWeek: Math.max(1, days.length) });
    setSaving(false);
  }

  return (
    <div className="flex flex-col gap-6 pb-28">
      <TextField label="Program name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      <ol className="flex flex-col gap-4">
        {draft.days.map((day, di) => {
          const labels = supersetLabels(day.exercises.map((e, i) => ({ id: String(i), supersetGroup: e.supersetGroup })));
          return (
            <li key={day.id} className="overflow-hidden rounded-card border border-border bg-surface">
              <div className="flex items-end gap-1 border-b border-border p-3 pl-4">
                <TextField
                  label={`Day ${di + 1}`}
                  value={day.label}
                  onChange={(e) => setDay(di, (d) => ({ ...d, label: e.target.value }))}
                  className="min-w-0 flex-1"
                />
                <IconButton label={`Move day ${di + 1} up`} icon={<ArrowUp />} disabled={di === 0} onClick={() => setDraft((p) => ({ ...p, days: moveItem(p.days, di, di - 1) }))} />
                <IconButton
                  label={`Move day ${di + 1} down`}
                  icon={<ArrowDown />}
                  disabled={di === draft.days.length - 1}
                  onClick={() => setDraft((p) => ({ ...p, days: moveItem(p.days, di, di + 1) }))}
                />
                <IconButton
                  label={`Remove day ${di + 1}`}
                  icon={<Trash2 />}
                  disabled={draft.days.length === 1}
                  onClick={() => setDraft((p) => ({ ...p, days: p.days.filter((_, i) => i !== di) }))}
                />
              </div>
              {day.exercises.length === 0 ? <p className="px-4 py-4 text-15 text-text-2">No exercises yet.</p> : null}
              <ul className="[&>*+*]:border-t [&>*+*]:border-border">
                {day.exercises.map((e, ei) => {
                  const def = getExercise(e.exerciseId, data.customExercises);
                  const name = def?.name ?? e.exerciseId;
                  return (
                    <li key={`${e.exerciseId}-${ei}`} className="flex items-center gap-1 pr-1.5">
                      <button type="button" onClick={() => setEditing({ day: di, index: ei })} className="flex min-h-15 min-w-0 flex-1 items-center gap-3 py-2 pl-4 text-left active:bg-surface-2">
                        <span className="w-6 shrink-0 font-mono text-13 text-text-3">{labels.get(String(ei)) ?? ei + 1}</span>
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-15 font-medium text-text">{name}</span>
                          <span className="font-mono text-13 text-text-2">
                            {targetText({ sets: e.sets, repMin: e.repMin, repMax: e.repMax, restS: e.restS }, def?.tracking)} · {restText(e.restS)}
                          </span>
                        </span>
                      </button>
                      <IconButton
                        label={`Move ${name} up`}
                        icon={<ArrowUp />}
                        size="sm"
                        disabled={ei === 0}
                        onClick={() => setDay(di, (d) => ({ ...d, exercises: moveItem(d.exercises, ei, ei - 1) }))}
                      />
                      <IconButton
                        label={`Move ${name} down`}
                        icon={<ArrowDown />}
                        size="sm"
                        disabled={ei === day.exercises.length - 1}
                        onClick={() => setDay(di, (d) => ({ ...d, exercises: moveItem(d.exercises, ei, ei + 1) }))}
                      />
                    </li>
                  );
                })}
              </ul>
              <div className="border-t border-border p-2">
                <Button variant="ghost" size="sm" leadingIcon={<Plus />} onClick={() => setPicking({ day: di })}>
                  Add exercise
                </Button>
              </div>
            </li>
          );
        })}
      </ol>
      <PlanVolume program={live} ctx={ctx} custom={data.customExercises} variant="compact" title="Weekly volume · live" showNote={false} />
      <Button
        variant="secondary"
        leadingIcon={<Plus />}
        onClick={() =>
          setDraft((p) => ({ ...p, days: [...p.days, { id: `${p.id}:d${Date.now().toString(36)}`, label: `Day ${p.days.length + 1}`, focus: [], exercises: [] }] }))
        }
      >
        Add day
      </Button>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-bg/90 pb-safe backdrop-blur-xl lg:left-64">
        <div className="mx-auto flex max-w-[760px] gap-2 px-gutter py-3 lg:px-8">
          <Button variant="secondary" size="lg" onClick={onCancel} className="flex-1">
            Cancel
          </Button>
          <Button variant="primary" size="lg" loading={saving} onClick={save} className="flex-[2]">
            Save program
          </Button>
        </div>
      </div>

      <Sheet open={!!current} onOpenChange={(o) => !o && setEditing(null)} title={currentDef?.name ?? "Exercise"}>
        {current && editing ? (
          <div className="flex flex-col gap-5">
            <Stepper label={isMetcon(current) ? "Rounds" : "Sets"} value={current.sets} onValueChange={(v) => setExercise(editing.day, editing.index, { sets: Math.max(1, Math.round(v)) })} min={1} max={10} integer />
            {currentDef && isCardio(currentDef) ? (
              // A run or an erg is one distance, not a range.
              <Stepper label="Distance" unit="m" value={current.repMax} step={targetStep} onValueChange={(v) => setExercise(editing.day, editing.index, { repMin: v, repMax: v })} min={targetStep} max={10_000} integer />
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <Stepper
                  label={currentDef?.tracking === "duration" ? "Min (s)" : currentDef?.tracking === "carry" ? "Min (m)" : "Min reps"}
                  value={current.repMin}
                  step={targetStep}
                  onValueChange={(v) => setExercise(editing.day, editing.index, { repMin: v, repMax: Math.max(v, current.repMax) })}
                  min={1}
                  integer
                />
                <Stepper
                  label={currentDef?.tracking === "duration" ? "Max (s)" : currentDef?.tracking === "carry" ? "Max (m)" : "Max reps"}
                  value={current.repMax}
                  step={targetStep}
                  onValueChange={(v) => setExercise(editing.day, editing.index, { repMax: v, repMin: Math.min(v, current.repMin) })}
                  min={1}
                  integer
                />
              </div>
            )}
            <Stepper label="Rest" unit="s" value={current.restS} step={15} onValueChange={(v) => setExercise(editing.day, editing.index, { restS: v })} min={0} max={600} integer />
            <Select
              label="Superset"
              hint={isMetcon(current) ? "One movement after the other, then rest. Rounds and rest are shared by the whole metcon." : "Consecutive exercises with the same letter alternate."}
              value={current.supersetGroup ?? "none"}
              onValueChange={(v) => setExercise(editing.day, editing.index, { supersetGroup: v === "none" ? null : v })}
              options={[{ value: "none", label: "None" }, ...GROUPS.map((g) => ({ value: g, label: `Group ${g}` })), { value: METCON_GROUP, label: "Metcon" }]}
            />
            <Disclosure variant="card" title="Advanced: role and progression" contentClassName="flex flex-col gap-4">
                <Select
                  label="Role"
                  hint="Sets the effort target, warm-ups and how it pairs in supersets."
                  value={current.role ?? "auto"}
                  onValueChange={(v) => setExercise(editing.day, editing.index, { role: v === "auto" ? null : (v as ExerciseRole) })}
                  options={[
                    { value: "auto", label: `Automatic (${ROLE_LABEL[inferRole(draft.days[editing.day]!.exercises, editing.index, data.customExercises)]})` },
                    ...ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] })),
                  ]}
                />
                <Select
                  label="Progression"
                  hint={current.progression ? describeProgression(current.progression) : "Credo picks the mode that suits the exercise and your level."}
                  value={current.progression ?? "auto"}
                  onValueChange={(v) => setExercise(editing.day, editing.index, { progression: v === "auto" ? null : (v as ProgressionMode) })}
                  options={[{ value: "auto", label: "Automatic" }, ...MODES.map((m) => ({ value: m, label: progressionName(m) }))]}
                />
            </Disclosure>
            <TextField label="Notes (optional)" value={current.notes ?? ""} onChange={(e) => setExercise(editing.day, editing.index, { notes: e.target.value || undefined })} />
            <div className="flex gap-2">
              <Button
                variant="secondary"
                leadingIcon={<ArrowLeftRight />}
                className="flex-1"
                onClick={() => {
                  const { day, index } = editing;
                  setEditing(null);
                  setPicking({ day, swapIndex: index });
                }}
              >
                Swap
              </Button>
              <Button
                variant="ghost"
                leadingIcon={<X />}
                className="flex-1 text-danger-ink"
                onClick={() => {
                  const { day, index } = editing;
                  setEditing(null);
                  setDay(day, (d) => ({ ...d, exercises: d.exercises.filter((_, i) => i !== index) }));
                }}
              >
                Remove
              </Button>
            </div>
          </div>
        ) : null}
      </Sheet>
      <PickExerciseSheet
        open={!!picking}
        onOpenChange={(o) => !o && setPicking(null)}
        title={picking?.swapIndex != null ? "Swap exercise" : "Add exercise"}
        pickLabel={picking?.swapIndex != null ? "Swap to" : "Add"}
        onPick={pick}
      />
    </div>
  );
}
