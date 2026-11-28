"use client";

import { useState } from "react";
import { Button, Chip, ChipGroup, Sheet, TextField, toast } from "@/components/ui";
import { create } from "@/data/repo";
import { useNow } from "@/lib/app-hooks";
import { addDays } from "@/domain";
import type { CardioProtocol, CardioSession } from "@/domain/types";
import type { SessionDraft } from "./session-sheet";
import { useOpenKey } from "./use-open-key";

/** The three ways to log cardio: what it was, in the lifter's words. */
export const QUICK_CARDIO: ReadonlyArray<{ protocol: CardioProtocol; label: string; line: string }> = [
  { protocol: "zone2", label: "Zone 2", line: "Easy, can still talk" },
  { protocol: "intervals", label: "HIIT", line: "Hard intervals" },
  { protocol: "free", label: "Other", line: "Anything else" },
];

const PRESETS = [15, 20, 30, 45, 60] as const;
const MAX_MIN = 600;

/**
 * Log cardio in two taps: how long (a preset or a number) and save. It counts as finishing now,
 * or at the same time yesterday. The activity, distance, heart rate and power are one tap away in
 * the full form ("More details"), prefilled with what is here.
 */
export function QuickLogSheet(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  protocol: CardioProtocol;
  onMoreDetails: (draft: SessionDraft) => void;
}) {
  return <QuickLogForm key={useOpenKey(props.open)} {...props} />;
}

function QuickLogForm({
  open,
  onOpenChange,
  protocol,
  onMoreDetails,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  protocol: CardioProtocol;
  onMoreDetails: (draft: SessionDraft) => void;
}) {
  const now = useNow();
  const kind = QUICK_CARDIO.find((q) => q.protocol === protocol) ?? QUICK_CARDIO[0]!;
  const [minutes, setMinutes] = useState<number | null>(null);
  const [day, setDay] = useState<"today" | "yesterday">("today");
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);

  const valid = minutes != null && minutes >= 1 && minutes <= MAX_MIN;
  const error = tried && !valid ? (minutes != null && minutes > MAX_MIN ? `Up to ${MAX_MIN} minutes` : "How many minutes?") : undefined;
  const durationS = (minutes ?? 0) * 60;
  // Finished now (or at this time yesterday): it started that long before.
  const startedAt = (day === "today" ? now : addDays(now, -1)) - durationS * 1000;
  const draft = (): SessionDraft => ({ type: "other", protocol, startedAt, durationS });

  const save = async () => {
    setTried(true);
    if (!valid) return;
    setSaving(true);
    try {
      const saved: CardioSession | undefined = await create("cardioSessions", {
        type: "other",
        protocol,
        startedAt,
        durationS,
        distanceM: null,
        avgHr: null,
        maxHr: null,
        avgWatts: null,
        rpe: null,
        zoneSeconds: null,
        calories: null,
        source: "manual",
      });
      if (saved) {
        onOpenChange(false);
        toast({ title: `${kind.label} · ${minutes} min logged`, type: "success" });
      }
    } catch {
      toast({ title: "Could not save the session", type: "error" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={kind.label === "Other" ? "Other cardio" : kind.label}
      footer={
        <div className="flex flex-col gap-1">
          <Button variant="ember" size="lg" block loading={saving} onClick={save}>
            Save
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              onOpenChange(false);
              onMoreDetails(draft());
            }}
          >
            More details
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5 pb-2">
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-3 text-15 font-medium text-text">How long?</legend>
          <ChipGroup
            label="Quick picks"
            value={minutes != null && (PRESETS as readonly number[]).includes(minutes) ? String(minutes) : null}
            onValueChange={(v) => v && setMinutes(Number(v))}
          >
            {PRESETS.map((m) => (
              <Chip key={m} value={String(m)}>
                <span className="font-mono">{m}</span> min
              </Chip>
            ))}
          </ChipGroup>
          <TextField
            label="Minutes"
            hideLabel
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_MIN}
            placeholder="Or type minutes"
            value={minutes ?? ""}
            onChange={(e) => setMinutes(e.target.value === "" ? null : Math.round(Number(e.target.value)))}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
            }}
            trailing={<span className="text-15 text-text-2">min</span>}
            error={error}
            inputClassName="font-mono text-17"
          />
        </fieldset>
        <fieldset className="flex flex-col">
          <legend className="mb-3 text-15 font-medium text-text">When?</legend>
          <ChipGroup label="When" value={day} onValueChange={(v) => v && setDay(v as "today" | "yesterday")}>
            <Chip value="today">Today</Chip>
            <Chip value="yesterday">Yesterday</Chip>
          </ChipGroup>
        </fieldset>
      </div>
    </Sheet>
  );
}
