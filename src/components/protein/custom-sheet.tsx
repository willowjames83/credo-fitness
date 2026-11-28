"use client";

import { useState } from "react";
import { Button, Sheet, Stepper, Switch, TextField } from "@/components/ui";
import type { ProteinPreset } from "@/domain";
import { createPreset } from "./actions";
import type { AddRequest } from "./protein-screen";

/** Any amount, with an optional label and the option to keep it as a preset. */
export function CustomAmountSheet({
  open,
  onOpenChange,
  onAdd,
  presets,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (req: AddRequest) => void;
  presets: readonly ProteinPreset[];
}) {
  const [grams, setGrams] = useState(25);
  const [label, setLabel] = useState("");
  const [save, setSave] = useState(false);
  const valid = grams > 0 && grams <= 500;

  function submit() {
    if (!valid) return;
    onAdd({ grams, label: label.trim() || null });
    if (save) void createPreset(label.trim() || `${grams} g`, grams, presets);
    onOpenChange(false);
    setLabel("");
    setSave(false);
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Custom amount"
      footer={
        <Button variant="ember" size="lg" block disabled={!valid} onClick={submit}>
          Add {grams} g
        </Button>
      }
    >
      <form
        id="custom-protein"
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Stepper
          label="Protein"
          value={grams}
          onValueChange={setGrams}
          step={5}
          min={1}
          max={500}
          unit="g"
          size="lg"
          integer
        />
        <TextField
          label="What was it?"
          placeholder="Optional, e.g. Salmon and rice"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={60}
          enterKeyHint="done"
        />
        <Switch
          checked={save}
          onCheckedChange={setSave}
          label="Save as a preset"
          description="Adds a one-tap chip for next time."
        />
      </form>
    </Sheet>
  );
}
