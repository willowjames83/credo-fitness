"use client";

import { useState } from "react";
import { DurationAndDay, useQuickLog } from "@/components/cardio/quick-log-fields";
import { useOpenKey } from "@/components/cardio/use-open-key";
import { Button, Chip, ChipGroup, Sheet, toast } from "@/components/ui";
import { create } from "@/data/repo";
import type { MobilitySession } from "@/domain/types";
import { useNow } from "@/lib/app-hooks";

/** Pilates has no kind of its own: it is mobility practice, named by its routine name. */
const CLASSES = {
  Yoga: "yoga",
  Pilates: "mobility",
} as const satisfies Record<string, MobilitySession["kind"]>;
type ClassName = keyof typeof CLASSES;

const PRESETS = [30, 45, 60, 75, 90] as const;

/** Log a yoga or Pilates class. It counts as one session towards the week's stability goal and score. */
export function ClassSheet(props: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return <ClassForm key={useOpenKey(props.open)} {...props} />;
}

function ClassForm({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [name, setName] = useState<ClassName>("Yoga");
  const [saving, setSaving] = useState(false);
  const log = useQuickLog(useNow());

  const save = async () => {
    if (!log.check()) return;
    setSaving(true);
    try {
      const saved = await create("mobilitySessions", {
        kind: CLASSES[name],
        routineName: name,
        startedAt: log.startedAt,
        durationS: log.durationS,
        drillIds: [],
        workoutId: null,
      });
      if (saved) {
        onOpenChange(false);
        toast({ title: `${name} · ${log.minutes} min logged`, type: "success" });
      }
    } catch {
      toast({ title: "Could not save the class", type: "error" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Log a class"
      description="It counts as one stability session."
      footer={
        <Button variant="ember" size="lg" block loading={saving} onClick={save}>
          Save
        </Button>
      }
    >
      <div className="flex flex-col gap-5 pb-2">
        <ChipGroup label="Class" value={name} onValueChange={(v) => v && setName(v as ClassName)}>
          {Object.keys(CLASSES).map((c) => (
            <Chip key={c} value={c}>
              {c}
            </Chip>
          ))}
        </ChipGroup>
        <DurationAndDay log={log} presets={PRESETS} onEnter={() => void save()} />
      </div>
    </Sheet>
  );
}
