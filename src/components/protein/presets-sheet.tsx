"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { Button, IconButton, ListGroup, Sheet, Stepper, TextField } from "@/components/ui";
import type { ProteinPreset } from "@/domain";
import { createPreset, deletePreset, movePreset, updatePreset } from "./actions";
import { Grams } from "./grams";

type Mode = { kind: "list" } | { kind: "edit"; preset: ProteinPreset | null };

/** Manage presets: create, rename, change grams, reorder, delete. */
export function PresetsSheet({
  open,
  onOpenChange,
  presets,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  presets: readonly ProteinPreset[];
}) {
  const [mode, setMode] = useState<Mode>({ kind: "list" });
  // A new user opens straight into the form.
  const effective: Mode =
    mode.kind === "list" && presets.length === 0 ? { kind: "edit", preset: null } : mode;

  function close(next: boolean) {
    onOpenChange(next);
    if (!next) setMode({ kind: "list" });
  }

  if (effective.kind === "edit") {
    const p = effective.preset;
    return (
      <Sheet
        open={open}
        onOpenChange={close}
        title={p ? "Edit preset" : "New preset"}
        description={p ? undefined : "A one-tap add for something you eat often."}
      >
        <PresetForm
          key={p?.id ?? "new"}
          preset={p}
          onCancel={presets.length ? () => setMode({ kind: "list" }) : () => close(false)}
          onSave={async (name, grams) => {
            if (p) await updatePreset(p.id, { name, grams });
            else await createPreset(name, grams, presets);
            setMode({ kind: "list" });
          }}
          onDelete={
            p
              ? async () => {
                  setMode({ kind: "list" });
                  await deletePreset(p);
                }
              : undefined
          }
        />
      </Sheet>
    );
  }

  return (
    <Sheet
      open={open}
      onOpenChange={close}
      title="Presets"
      description="Tap a preset to edit it. Use the arrows to reorder."
      footer={
        <Button
          variant="secondary"
          size="lg"
          block
          leadingIcon={<Plus />}
          onClick={() => setMode({ kind: "edit", preset: null })}
        >
          New preset
        </Button>
      }
    >
      <ListGroup>
        {presets.map((p, i) => (
          <div key={p.id} className="flex min-h-14 items-center gap-1 pr-2">
            <button
              type="button"
              onClick={() => setMode({ kind: "edit", preset: p })}
              className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 text-left transition-colors hover:bg-surface-2/60 active:bg-surface-2"
            >
              <span className="min-w-0 flex-1 truncate text-15 font-medium text-text">
                {p.name}
              </span>
              <Grams value={p.grams} className="shrink-0 text-15 text-text-2" />
            </button>
            <IconButton
              label={`Move ${p.name} up`}
              icon={<ArrowUp />}
              size="sm"
              disabled={i === 0}
              onClick={() => void movePreset(presets, p.id, -1)}
            />
            <IconButton
              label={`Move ${p.name} down`}
              icon={<ArrowDown />}
              size="sm"
              disabled={i === presets.length - 1}
              onClick={() => void movePreset(presets, p.id, 1)}
            />
          </div>
        ))}
      </ListGroup>
    </Sheet>
  );
}

function PresetForm({
  preset,
  onSave,
  onCancel,
  onDelete,
}: {
  preset: ProteinPreset | null;
  onSave: (name: string, grams: number) => Promise<void>;
  onCancel: () => void;
  onDelete?: () => Promise<void>;
}) {
  const [name, setName] = useState(preset?.name ?? "");
  const [grams, setGrams] = useState<number>(preset ? Math.round(preset.grams) : 30);
  const [touched, setTouched] = useState(false);
  const nameError =
    touched && !name.trim() ? "Give it a short name, like “Morning shake”." : undefined;

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (!name.trim() || !(grams > 0)) return;
        void onSave(name.trim(), grams);
      }}
    >
      <TextField
        label="Name"
        placeholder="Morning shake"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => setTouched(true)}
        error={nameError}
        maxLength={40}
        autoFocus={!preset}
      />
      <Stepper
        label="Protein"
        value={grams}
        onValueChange={setGrams}
        step={5}
        min={1}
        max={300}
        unit="g"
        size="lg"
        integer
      />
      <div className="flex flex-col gap-2 pt-1">
        <Button type="submit" variant="ember" size="lg" block>
          {preset ? "Save preset" : "Create preset"}
        </Button>
        <div className={onDelete ? "grid grid-cols-2 gap-2" : "grid"}>
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          {onDelete ? (
            <Button
              type="button"
              variant="secondary"
              className="text-danger-ink"
              onClick={() => void onDelete()}
            >
              Delete
            </Button>
          ) : null}
        </div>
      </div>
    </form>
  );
}
