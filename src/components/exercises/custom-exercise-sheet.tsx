"use client";

import { useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import { TextField } from "@/components/ui/text-field";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Chip, ChipGroup } from "@/components/ui/chip";
import { toast } from "@/components/ui/toast";
import { newId, put } from "@/data/repo";
import {
  ALL_EQUIPMENT,
  ALL_PATTERNS,
  MUSCLE_GROUPS,
  type Equipment,
  type ExerciseDefinition,
  type MovementPattern,
  type MuscleGroup,
  type TrackingMode,
} from "@/domain";
import { definitionFromDraft, draftErrors, draftFrom, type CustomExerciseDraft } from "./custom-exercise";
import { EQUIPMENT_LABEL, PATTERN_LABEL, TRACKING_LABEL } from "./labels";

/**
 * Create or edit a custom exercise in one sheet. Saved to `customExercises`; the engine then
 * treats it like any built-in exercise (search, swaps, logging, history).
 */
export function CustomExerciseSheet({
  open,
  onOpenChange,
  editing,
  initialName,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Existing custom definition to edit. */
  editing?: ExerciseDefinition | null;
  initialName?: string;
  onSaved?: (def: ExerciseDefinition) => void;
}) {
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? "Edit exercise" : "New exercise"}
      description={editing ? undefined : "It works everywhere a built-in exercise does."}
    >
      {open ? (
        <CustomExerciseForm
          key={editing?.id ?? "new"}
          editing={editing}
          initialName={initialName}
          onDone={(def) => {
            onOpenChange(false);
            onSaved?.(def);
          }}
        />
      ) : null}
    </Sheet>
  );
}

function CustomExerciseForm({
  editing,
  initialName,
  onDone,
}: {
  editing?: ExerciseDefinition | null;
  initialName?: string;
  onDone: (def: ExerciseDefinition) => void;
}) {
  const [draft, setDraft] = useState<CustomExerciseDraft>(() => ({ ...draftFrom(editing), ...(initialName && !editing ? { name: initialName } : {}) }));
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const errors = draftErrors(draft);
  const set = <K extends keyof CustomExerciseDraft>(k: K, v: CustomExerciseDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  async function save() {
    setTried(true);
    if (errors.name || errors.primary) return;
    setSaving(true);
    try {
      const id = editing?.id ?? newId();
      const definition = definitionFromDraft(id, draft, editing);
      await put("customExercises", { id, definition });
      toast({ title: editing ? "Exercise updated" : `${definition.name} added to your library`, type: "success" });
      onDone(definition);
    } catch {
      toast({ title: "Could not save the exercise", type: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <TextField
        label="Name"
        value={draft.name}
        onChange={(e) => set("name", e.target.value)}
        autoComplete="off"
        error={tried ? errors.name : undefined}
        placeholder="e.g. Landmine press"
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 label-caps text-text-2">Main muscles</legend>
        <ChipGroup
          label="Main muscles"
          multiple
          value={draft.primaryMuscles}
          onValueChange={(v) => set("primaryMuscles", v as MuscleGroup[])}
        >
          {MUSCLE_GROUPS.map((m) => (
            <Chip key={m.id} value={m.id} tone="ember">
              {m.label}
            </Chip>
          ))}
        </ChipGroup>
        {tried && errors.primary ? <p className="text-13 text-danger-ink">{errors.primary}</p> : null}
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 label-caps text-text-2">Also works (optional)</legend>
        <ChipGroup
          label="Secondary muscles"
          multiple
          value={draft.secondaryMuscles}
          onValueChange={(v) => set("secondaryMuscles", v as MuscleGroup[])}
        >
          {MUSCLE_GROUPS.filter((m) => !draft.primaryMuscles.includes(m.id)).map((m) => (
            <Chip key={m.id} value={m.id}>
              {m.label}
            </Chip>
          ))}
        </ChipGroup>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 label-caps text-text-2">Equipment</legend>
        <ChipGroup label="Equipment" multiple value={draft.equipment} onValueChange={(v) => set("equipment", v as Equipment[])}>
          {ALL_EQUIPMENT.map((e) => (
            <Chip key={e} value={e}>
              {EQUIPMENT_LABEL[e]}
            </Chip>
          ))}
        </ChipGroup>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Select<MovementPattern>
          label="Movement"
          value={draft.pattern}
          onValueChange={(v) => set("pattern", v)}
          options={ALL_PATTERNS.map((p) => ({ value: p, label: PATTERN_LABEL[p] }))}
        />
        <Select<TrackingMode>
          label="Logged as"
          value={draft.tracking}
          onValueChange={(v) => set("tracking", v)}
          options={(Object.keys(TRACKING_LABEL) as TrackingMode[]).map((t) => ({ value: t, label: TRACKING_LABEL[t] }))}
        />
      </div>
      <Switch
        checked={draft.perSide}
        onCheckedChange={(v) => set("perSide", v)}
        label="Load is per hand"
        description="You log what one hand holds: dumbbells, kettlebells."
      />
      <Switch
        checked={draft.unilateral}
        onCheckedChange={(v) => set("unilateral", v)}
        label="One side at a time"
        description="Single-arm or single-leg: a set is both sides, so it takes twice as long."
      />
      <Button type="submit" variant="primary" size="lg" block loading={saving}>
        {editing ? "Save changes" : "Create exercise"}
      </Button>
    </form>
  );
}
